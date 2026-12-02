// Hands a file to the user: the OS share sheet when it accepts files,
// otherwise a browser download.

/**
 * How long a download's object URL stays valid after the click. Safari reads
 * the URL after the click handler returns, so it cannot be revoked at once.
 */
const REVOKE_DELAY_MS = 60_000;

/**
 * Downloads a file through a temporary `<a download>` link.
 *
 * @param {File} file - The file to download. Its name is the suggested filename.
 * @returns {void}
 */
function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.name;
  anchor.hidden = true;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}

/**
 * Shares a file through the Web Share API, or downloads it when the browser
 * cannot share files.
 *
 * @param {File} file - The file to hand over. Its name is the suggested filename.
 * @returns {Promise<void>} Resolves when the share sheet closes or the download starts.
 * @throws {DOMException} Any navigator.share failure other than AbortError and NotAllowedError.
 * @remarks Closing the share sheet (AbortError) counts as done. A refused share
 * (NotAllowedError) falls back to a download: Safari refuses when the tap that
 * started the export is no longer "recent", which happens after a slow export.
 * @example
 * await shareOrDownloadFile(new File(['a,b\n1,2'], 'samples.csv', { type: 'text/csv' }));
 */
export async function shareOrDownloadFile(file) {
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
      if (err?.name !== 'NotAllowedError') throw err;
    }
  }
  downloadFile(file);
}
