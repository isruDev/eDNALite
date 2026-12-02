import { describe, it, expect, beforeEach, vi } from 'vitest';
import { startScanner, stopScanner } from '../js/scanner.js';

// Mock Html5Qrcode before module is imported
const mockStart = vi.fn();
const mockStop = vi.fn().mockResolvedValue(undefined);
const mockClear = vi.fn().mockResolvedValue(undefined);
let mockIsScanning = false;

vi.mock('../lib/html5-qrcode.min.js', () => ({
  Html5Qrcode: vi.fn().mockImplementation(() => ({
    start: mockStart,
    stop: mockStop,
    clear: mockClear,
    getState: () => (mockIsScanning ? 2 : 1),
  })),
  Html5QrcodeSupportedFormats: {
    QR_CODE: 0,
    CODE_128: 2,
    CODE_39: 3,
    EAN_13: 5,
    EAN_8: 6,
    UPC_A: 11,
    UPC_E: 12,
  },
}));

describe('startScanner', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsScanning = false;
  });

  it('initializes Html5Qrcode with containerId and formatsToSupport', async () => {
    const { Html5Qrcode } = await import('../lib/html5-qrcode.min.js');
    mockStart.mockResolvedValueOnce(undefined);

    await startScanner('qr-reader', vi.fn(), vi.fn());

    expect(Html5Qrcode).toHaveBeenCalledWith('qr-reader', expect.objectContaining({
      formatsToSupport: expect.arrayContaining([0, 2, 3, 5, 6, 11, 12]),
    }));
  });

  it('starts scanning with correct config', async () => {
    mockStart.mockResolvedValueOnce(undefined);

    await startScanner('qr-reader', vi.fn(), vi.fn());

    expect(mockStart).toHaveBeenCalledWith(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 250, height: 250 } },
      expect.any(Function),
      expect.any(Function)
    );
  });

  it('calls onSuccess and stops scanner on successful decode', async () => {
    const onSuccess = vi.fn();
    let capturedSuccessCallback;

    mockStart.mockImplementationOnce((_camera, _config, successCb) => {
      capturedSuccessCallback = successCb;
      return Promise.resolve();
    });
    mockStop.mockResolvedValueOnce(undefined);

    await startScanner('qr-reader', onSuccess, vi.fn());
    await capturedSuccessCallback('SAMPLE-001');

    expect(onSuccess).toHaveBeenCalledWith('SAMPLE-001');
    expect(mockStop).toHaveBeenCalled();
  });

  it('reports only the first decode when the camera reads the code again before it stops', async () => {
    const onSuccess = vi.fn();
    let decode;
    mockStart.mockImplementationOnce((_camera, _config, successCb) => {
      decode = successCb;
      return Promise.resolve();
    });

    await startScanner('qr-reader', onSuccess, vi.fn());
    await Promise.all([decode('SAMPLE-001'), decode('SAMPLE-001'), decode('SAMPLE-002')]);

    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onSuccess).toHaveBeenCalledWith('SAMPLE-001');
    expect(mockStop).toHaveBeenCalledTimes(1);
  });

  it('returns the scanner, without calling onSuccess, when the camera cannot start', async () => {
    const onSuccess = vi.fn();
    mockStart.mockRejectedValueOnce(new Error('Permission denied'));

    const scanner = await startScanner('qr-reader', onSuccess, vi.fn());

    expect(scanner.stop).toBe(mockStop);
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('calls onError with descriptive message on camera permission denied', async () => {
    const onError = vi.fn();
    mockStart.mockRejectedValueOnce(new Error('Permission denied'));

    await startScanner('qr-reader', vi.fn(), onError);

    expect(onError).toHaveBeenCalledWith(
      expect.stringContaining('camera')
    );
  });

  it('reports permission denied when the library rejects with a plain string', async () => {
    const onError = vi.fn();
    mockStart.mockRejectedValueOnce('Error getting userMedia, error = NotAllowedError: Permission denied');

    await startScanner('qr-reader', vi.fn(), onError);

    expect(onError).toHaveBeenCalledWith(
      'Camera permission denied. Please enable camera access in your browser settings.'
    );
  });

  it('reports the camera as unavailable for any other start failure', async () => {
    const onError = vi.fn();
    mockStart.mockRejectedValueOnce('Error getting userMedia, error = NotFoundError: Requested device not found');

    await startScanner('qr-reader', vi.fn(), onError);

    expect(onError).toHaveBeenCalledWith('Camera unavailable. Use manual entry instead.');
  });
});

describe('stopScanner', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsScanning = true;
  });

  it('calls stop and clear on the scanner instance', async () => {
    const fakeScanner = {
      stop: mockStop,
      clear: mockClear,
      getState: () => 2,
    };

    await stopScanner(fakeScanner);

    expect(mockStop).toHaveBeenCalled();
    expect(mockClear).toHaveBeenCalled();
  });

  it('still removes the viewfinder when the scanner is not running', async () => {
    const fakeScanner = {
      stop: vi.fn().mockRejectedValueOnce(new Error('Scanner not running')),
      clear: mockClear,
    };

    await expect(stopScanner(fakeScanner)).resolves.toBeUndefined();
    expect(mockClear).toHaveBeenCalledTimes(1);
  });

  it('does not throw when there is no viewfinder to remove', async () => {
    const fakeScanner = {
      stop: mockStop,
      clear: vi.fn(() => { throw new Error('Cannot clear while scan is ongoing'); }),
    };

    await expect(stopScanner(fakeScanner)).resolves.toBeUndefined();
  });

  it('does not throw when scanner is null', async () => {
    await expect(stopScanner(null)).resolves.toBeUndefined();
  });
});
