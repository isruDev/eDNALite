import { describe, it, expect, afterEach, vi } from 'vitest';
import { capturePhoto, downloadPhoto, sharePhoto } from '../js/photo.js';

/**
 * Stands in for the camera: captures the file input that capturePhoto opens.
 *
 * @returns {{ input: () => HTMLInputElement, choose: (file: File) => void, cancel: () => void }}
 *   Access to the opened input, and the two ways the user can leave the camera.
 */
function fakeCamera() {
  /** @type {HTMLInputElement|null} */
  let opened = null;
  vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function click() {
    opened = this;
  });
  return {
    input: () => opened,
    choose: (file) => {
      Object.defineProperty(opened, 'files', { value: [file] });
      opened.dispatchEvent(new Event('change'));
    },
    cancel: () => opened.dispatchEvent(new Event('cancel')),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('capturePhoto', () => {
  it('opens the rear camera for images', () => {
    const camera = fakeCamera();
    capturePhoto('River Study', 'S-001');
    expect(camera.input().type).toBe('file');
    expect(camera.input().accept).toBe('image/*');
    expect(camera.input().getAttribute('capture')).toBe('environment');
  });

  it('opens the camera from an input attached to the page', () => {
    const camera = fakeCamera();
    capturePhoto('River Study', 'S-001');
    expect(document.body.contains(camera.input())).toBe(true);
  });

  it('names the photo after the project and the sample, keeping its contents and type', async () => {
    const camera = fakeCamera();
    const promise = capturePhoto('River Study #1', 'S-001');
    camera.choose(new File(['photo-data'], 'IMG_0042.jpg', { type: 'image/jpeg' }));

    const photo = await promise;
    expect(photo.name).toBe('River_Study_1_S-001.jpg');
    expect(photo.type).toBe('image/jpeg');
    expect(photo.size).toBe('photo-data'.length);
  });

  it.each([
    ['image/png', 'png'],
    ['image/heic', 'heic'],
    ['image/webp', 'webp'],
    ['', 'jpg'],
  ])('gives a photo of type "%s" the extension .%s', async (type, extension) => {
    const camera = fakeCamera();
    const promise = capturePhoto('Lake', 'S-1');
    camera.choose(new File(['x'], 'original', { type }));
    expect((await promise).name).toBe(`Lake_S-1.${extension}`);
  });

  it('replaces characters in the sample ID that file systems reject', async () => {
    const camera = fakeCamera();
    const promise = capturePhoto('Lake', 'https://lab.example/s?id=7:A*');
    camera.choose(new File(['x'], 'original.jpg', { type: 'image/jpeg' }));
    expect((await promise).name).toBe('Lake_https_lab.example_s_id=7_A_.jpg');
  });

  it('resolves with null when the camera is closed without a photo', async () => {
    const camera = fakeCamera();
    const promise = capturePhoto('Study', 'S-002');
    camera.cancel();
    await expect(promise).resolves.toBeNull();
  });

  it('removes its input from the page afterwards', async () => {
    const camera = fakeCamera();
    const promise = capturePhoto('Study', 'S-002');
    camera.cancel();
    await promise;
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });
});

describe('downloadPhoto', () => {
  it('downloads the photo through a link, even when the phone could share it', async () => {
    vi.useFakeTimers();
    const share = vi.fn();
    vi.stubGlobal('navigator', { canShare: () => true, share });
    URL.createObjectURL = vi.fn().mockReturnValue('blob:photo');
    URL.revokeObjectURL = vi.fn();
    const names = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() { names.push(this.download); });
    const photo = new File(['data'], 'Lake_S-1.jpg', { type: 'image/jpeg' });

    const done = downloadPhoto(photo);
    await vi.advanceTimersByTimeAsync(1000);
    await expect(done).resolves.toBe('downloaded');

    expect(names).toEqual(['Lake_S-1.jpg']);
    expect(share).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});

describe('sharePhoto', () => {
  it('opens the share sheet with the photo', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { canShare: () => true, share });
    const photo = new File(['data'], 'Lake_S-1.jpg', { type: 'image/jpeg' });

    await expect(sharePhoto(photo)).resolves.toBe('shared');

    expect(share).toHaveBeenCalledWith({ files: [photo] });
  });

  it.each([
    ['NotAllowedError', 'refused'],
    ['AbortError', 'dismissed'],
  ])('reports %s as %s, without downloading', async (name, outcome) => {
    vi.stubGlobal('navigator', { canShare: () => true, share: vi.fn().mockRejectedValue(new DOMException('x', name)) });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const photo = new File(['data'], 'Lake_S-1.jpg', { type: 'image/jpeg' });

    await expect(sharePhoto(photo)).resolves.toBe(outcome);

    expect(click).not.toHaveBeenCalled();
  });
});
