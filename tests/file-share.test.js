import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { shareOrDownloadFile } from '../js/file-share.js';

const FILE = new File(['a,b\n1,2'], 'samples.csv', { type: 'text/csv' });

/** @type {Array<{ download: string, href: string, attached: boolean }>} */
let downloads;

beforeEach(() => {
  downloads = [];
  vi.useFakeTimers();
  URL.createObjectURL = vi.fn().mockReturnValue('blob:mock-url');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() {
    downloads.push({ download: this.download, href: this.href, attached: document.body.contains(this) });
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('shareOrDownloadFile', () => {
  it('opens the share sheet with the file when the browser can share files', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { canShare: (data) => data.files?.[0] === FILE, share });

    await shareOrDownloadFile(FILE);

    expect(share).toHaveBeenCalledWith({ files: [FILE] });
    expect(downloads).toEqual([]);
  });

  it.each([
    ['canShare reports that files cannot be shared', { canShare: () => false, share: vi.fn() }],
    ['the browser has no canShare', {}],
  ])('downloads the file when %s', async (_case, fakeNavigator) => {
    vi.stubGlobal('navigator', fakeNavigator);

    await shareOrDownloadFile(FILE);

    expect(downloads).toEqual([{ download: 'samples.csv', href: 'blob:mock-url', attached: true }]);
    expect(document.querySelector('a[download]')).toBeNull();
  });

  it('keeps the download URL alive until the browser has read it, then frees it', async () => {
    vi.stubGlobal('navigator', {});

    await shareOrDownloadFile(FILE);

    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
  });

  it('treats a closed share sheet as done: no error and no download', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('User cancelled', 'AbortError'));
    vi.stubGlobal('navigator', { canShare: () => true, share });

    await expect(shareOrDownloadFile(FILE)).resolves.toBeUndefined();
    expect(downloads).toEqual([]);
  });

  it('downloads the file when the browser refuses to open the share sheet', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('No user gesture', 'NotAllowedError'));
    vi.stubGlobal('navigator', { canShare: () => true, share });

    await shareOrDownloadFile(FILE);

    expect(downloads).toHaveLength(1);
    expect(downloads[0].download).toBe('samples.csv');
  });

  it('rejects with any other share failure', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('Share target failed', 'DataError'));
    vi.stubGlobal('navigator', { canShare: () => true, share });

    await expect(shareOrDownloadFile(FILE)).rejects.toThrow('Share target failed');
    expect(downloads).toEqual([]);
  });
});
