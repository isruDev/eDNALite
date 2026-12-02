import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { shareOrDownloadFile, downloadFileToDevice, DOWNLOAD_SETTLE_MS, SHARE_OUTCOME } from '../js/file-share.js';

const FILE = new File(['a,b\n1,2'], 'samples.csv', { type: 'text/csv' });

/**
 * Downloads a file under fake timers, letting the wait after the link click pass.
 *
 * @param {File} file - The file to download.
 * @returns {Promise<void>} Resolves when shareOrDownloadFile resolves.
 */
async function downloadWithFakeTimers(file) {
  const done = shareOrDownloadFile(file);
  await vi.advanceTimersByTimeAsync(DOWNLOAD_SETTLE_MS);
  return done;
}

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

    await expect(shareOrDownloadFile(FILE)).resolves.toBe(SHARE_OUTCOME.SHARED);

    expect(share).toHaveBeenCalledWith({ files: [FILE] });
    expect(downloads).toEqual([]);
  });

  it.each([
    ['canShare reports that files cannot be shared', { canShare: () => false, share: vi.fn() }],
    ['the browser has no canShare', {}],
  ])('downloads the file when %s', async (_case, fakeNavigator) => {
    vi.stubGlobal('navigator', fakeNavigator);

    await expect(downloadWithFakeTimers(FILE)).resolves.toBe(SHARE_OUTCOME.DOWNLOADED);

    expect(downloads).toEqual([{ download: 'samples.csv', href: 'blob:mock-url', attached: true }]);
    expect(document.querySelector('a[download]')).toBeNull();
  });

  it('resolves only after the download has had time to start, so a route change cannot cancel it', async () => {
    vi.stubGlobal('navigator', {});
    let settled = false;

    const done = shareOrDownloadFile(FILE).then(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(DOWNLOAD_SETTLE_MS - 1);

    expect(downloads).toHaveLength(1);
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(settled).toBe(true);
  });

  it('waits long enough for Mac WebKit, which needs more than 300 ms', () => {
    expect(DOWNLOAD_SETTLE_MS).toBeGreaterThan(300);
  });

  it('keeps the download URL alive until the browser has read it, then frees it', async () => {
    vi.stubGlobal('navigator', {});

    await downloadWithFakeTimers(FILE);

    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
  });

  it('treats a closed share sheet as done: no error and no download', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('User cancelled', 'AbortError'));
    vi.stubGlobal('navigator', { canShare: () => true, share });

    await expect(shareOrDownloadFile(FILE)).resolves.toBe(SHARE_OUTCOME.DISMISSED);
    expect(downloads).toEqual([]);
  });

  it('downloads the file instead when the browser refuses to share it (Chrome Android and .db/.json)', async () => {
    const refused = new DOMException('Permission denied', 'NotAllowedError');
    vi.stubGlobal('navigator', { canShare: () => true, share: vi.fn().mockRejectedValue(refused) });

    await expect(downloadWithFakeTimers(FILE)).resolves.toBe(SHARE_OUTCOME.REFUSED_DOWNLOADED);

    expect(downloads).toEqual([{ download: 'samples.csv', href: 'blob:mock-url', attached: true }]);
  });

  it('waits for a refused-then-downloaded file to start, like any other download', async () => {
    const refused = new DOMException('Permission denied', 'NotAllowedError');
    vi.stubGlobal('navigator', { canShare: () => true, share: vi.fn().mockRejectedValue(refused) });
    let settled = false;

    const done = shareOrDownloadFile(FILE).then(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(DOWNLOAD_SETTLE_MS - 1);
    expect(downloads).toHaveLength(1);
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(settled).toBe(true);
  });

  it('reports a refused share without downloading when the caller asks for no download', async () => {
    const refused = new DOMException('Permission denied', 'NotAllowedError');
    vi.stubGlobal('navigator', { canShare: () => true, share: vi.fn().mockRejectedValue(refused) });

    await expect(shareOrDownloadFile(FILE, { downloadIfRefused: false })).resolves.toBe(SHARE_OUTCOME.REFUSED);

    expect(downloads).toEqual([]);
  });

  it('names five distinct outcomes in a frozen object', () => {
    expect(new Set(Object.values(SHARE_OUTCOME)).size).toBe(5);
    expect(Object.isFrozen(SHARE_OUTCOME)).toBe(true);
  });

  it.each([
    ['the share target fails', new DOMException('Share target failed', 'DataError')],
    ['the failure is not a DOMException', new Error('Network failure')],
  ])('rejects, without downloading, when %s', async (_case, failure) => {
    vi.stubGlobal('navigator', { canShare: () => true, share: vi.fn().mockRejectedValue(failure) });

    await expect(shareOrDownloadFile(FILE)).rejects.toBe(failure);
    expect(downloads).toEqual([]);
  });
});

describe('downloadFileToDevice', () => {
  it('downloads without the share sheet and resolves once the download has had time to start', async () => {
    const share = vi.fn();
    vi.stubGlobal('navigator', { canShare: () => true, share });
    let settled = false;

    const done = downloadFileToDevice(FILE).then((outcome) => { settled = true; return outcome; });
    await vi.advanceTimersByTimeAsync(DOWNLOAD_SETTLE_MS - 1);
    expect(downloads).toEqual([{ download: 'samples.csv', href: 'blob:mock-url', attached: true }]);
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await expect(done).resolves.toBe(SHARE_OUTCOME.DOWNLOADED);
    expect(share).not.toHaveBeenCalled();
  });
});
