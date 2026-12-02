// Hands a file to the user: the OS share sheet when it accepts files,
// otherwise a browser download.

/**
 * How long a download's object URL stays valid after the click. Safari reads
 * the URL after the click handler returns, so it cannot be revoked at once.
 */
const REVOKE_DELAY_MS = 60_000;

/**
 * How long a download waits after the link click before it counts as started.
 * Safari cancels a download when the page changes route too soon after the
 * click: Mac WebKit needed more than one task and passed at 300 ms; 1 s leaves
 * margin for slow phones.
 */
export const DOWNLOAD_SETTLE_MS = 1000;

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
 * @throws {DOMException} Any navigator.share failure other than the user closing the share sheet.
 * @remarks Closing the share sheet (AbortError) counts as done, not as an
 * error. A share the browser refuses (NotAllowedError) is thrown, so the
 * caller can tell the user the file was not saved. A download resolves
 * DOWNLOAD_SETTLE_MS after the link click, so a caller that changes route next
 * does not cancel it in Safari.
 * @example
 * await shareOrDownloadFile(new File(['a,b\n1,2'], 'samples.csv', { type: 'text/csv' }));
 */
export async function shareOrDownloadFile(file) {
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (err) {
      if (err?.name !== 'AbortError') throw err;
    }
    return;
  }
  downloadFile(file);
  await new Promise((resolve) => { setTimeout(resolve, DOWNLOAD_SETTLE_MS); });
}
