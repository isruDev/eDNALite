// Camera barcode scanner, wrapping html5-qrcode.
// The library is a UMD script: index.html loads it as a global, tests import it.
import { sanitizePipes } from './reserved-pipe.js';

let Html5Qrcode;
let Html5QrcodeSupportedFormats;
if (typeof window !== 'undefined' && window.Html5Qrcode) {
  Html5Qrcode = window.Html5Qrcode;
  Html5QrcodeSupportedFormats = window.Html5QrcodeSupportedFormats;
} else {
  const mod = await import('../lib/html5-qrcode.min.js');
  Html5Qrcode = mod.Html5Qrcode;
  Html5QrcodeSupportedFormats = mod.Html5QrcodeSupportedFormats;
}

/**
 * The part of an html5-qrcode scanner instance this app uses.
 *
 * @typedef {Object} Scanner
 * @property {(camera: { facingMode: string }, config: { fps: number, qrbox: { width: number, height: number } },
 *   onDecode: (text: string) => void, onFrameError: (message: string) => void) => Promise<void>} start - Opens the camera.
 * @property {() => Promise<void>} stop - Closes the camera.
 * @property {() => void|Promise<void>} clear - Removes the viewfinder from the page.
 */

/**
 * Starts the camera and scans for a QR code or barcode.
 *
 * @param {string} containerId - id of the element that shows the camera feed.
 * @param {(decodedText: string) => void} onSuccess - Called once, with the first decoded text. The scanner then stops.
 * @param {(message: string) => void} onError - Called with a user-facing message when the camera cannot start.
 * @returns {Promise<Scanner>} The scanner instance, to pass to stopScanner().
 * @remarks Uses the rear camera at 10 fps with a 250x250 scan box. Camera
 * start failures never throw: they go to onError, which says whether
 * permission was denied or the camera is unavailable.
 * @example
 * const scanner = await startScanner('qr-reader', (text) => saveId(text), (message) => showToast(message, 'error'));
 */
export async function startScanner(containerId, onSuccess, onError) {
  const scanner = new Html5Qrcode(containerId, {
    formatsToSupport: [
      Html5QrcodeSupportedFormats.QR_CODE,
      Html5QrcodeSupportedFormats.CODE_128,
      Html5QrcodeSupportedFormats.CODE_39,
      Html5QrcodeSupportedFormats.EAN_13,
      Html5QrcodeSupportedFormats.EAN_8,
      Html5QrcodeSupportedFormats.UPC_A,
      Html5QrcodeSupportedFormats.UPC_E,
    ],
  });

  let decoded = false;

  /**
   * Reports the first decoded text, then stops the camera.
   *
   * @param {string} decodedText - Text read from the code.
   * @returns {Promise<void>} Resolves when the camera has stopped.
   * @remarks The library keeps decoding frames until the camera has stopped,
   * so later calls are ignored. The text is passed on with "|" and "｜" as
   * "/" (js/reserved-pipe.js): a label code fires no input event.
   */
  const handleSuccess = async (decodedText) => {
    if (decoded) return;
    decoded = true;
    onSuccess(sanitizePipes(decodedText));
    await stopScanner(scanner);
  };

  /**
   * Ignores per-frame "no code found" reports from the library.
   *
   * @returns {void}
   */
  const ignoreFrameError = () => {};

  const cameraConfig = { facingMode: 'environment' };
  const qrConfig = { fps: 10, qrbox: { width: 250, height: 250 } };

  let waiting = null;
  try {
    const starting = scanner.start(cameraConfig, qrConfig, handleSuccess, ignoreFrameError);
    waiting = showWaitingStatus(containerId);
    await starting;
  } catch (error) {
    // html5-qrcode rejects with a plain string, browsers with an Error.
    const errorMsg = String(error?.message ?? error).toLowerCase();
    if (errorMsg.includes('permission') || errorMsg.includes('denied') || errorMsg.includes('notallowed')) {
      onError('Camera permission denied. Please enable camera access in your browser settings.');
    } else {
      onError('Camera unavailable. Use manual entry instead.');
    }
  } finally {
    waiting?.remove();
  }

  return scanner;
}

/** Shown in the scanner box until the camera picture appears or fails. */
const WAITING_TEXT = 'Waiting for camera permission...';

/**
 * Puts a line in the scanner box that says the app waits for the camera.
 *
 * @param {string} containerId - id of the element that shows the camera feed.
 * @returns {HTMLElement|null} The status line, or null when the element does not exist.
 * @remarks Called right after the library's start(): start() empties the
 * container first, then waits for the browser's permission prompt. Without
 * this line the box is black and empty while the iOS prompt is open.
 */
function showWaitingStatus(containerId) {
  const container = typeof document === 'undefined' ? null : document.getElementById(containerId);
  if (!container) return null;
  const status = document.createElement('p');
  status.className = 'scanner-status';
  status.setAttribute('role', 'status');
  status.textContent = WAITING_TEXT;
  container.prepend(status);
  return status;
}

/**
 * Stops a scanner and removes its viewfinder.
 *
 * @param {Scanner|null} scanner - The scanner to stop. null does nothing.
 * @returns {Promise<void>} Resolves when the scanner is stopped and cleared.
 * @remarks Never throws: a scanner that is not running rejects stop(), and
 * that is ignored.
 * @example
 * await stopScanner(scanner);
 */
export async function stopScanner(scanner) {
  if (!scanner) {
    return;
  }

  try {
    await scanner.stop();
  } catch {
    // Not running: nothing to stop.
  }

  try {
    await scanner.clear();
  } catch {
    // Nothing rendered: nothing to clear.
  }
}
