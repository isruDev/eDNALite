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
 * What happened to a file handed to shareOrDownloadFile.
 *
 * - SHARED: the share sheet took the file.
 * - DISMISSED: the share sheet opened and the user closed it without sharing.
 * - DOWNLOADED: the browser cannot share files, so the file was downloaded.
 * - REFUSED_DOWNLOADED: the browser said it could share the file, then refused
 *   it (NotAllowedError), so the file was downloaded instead.
 * - REFUSED: the browser refused the share and the caller asked for no download.
 *
 * @readonly
 * @enum {string}
 */
export const SHARE_OUTCOME = Object.freeze({
  SHARED: 'shared',
  DISMISSED: 'dismissed',
  DOWNLOADED: 'downloaded',
  REFUSED_DOWNLOADED: 'refused-downloaded',
  REFUSED: 'refused',
});

/**
 * Downloads a file, then waits DOWNLOAD_SETTLE_MS so a route change right
 * after cannot cancel the download in Safari.
 *
 * @param {File} file - The file to download.
 * @returns {Promise<void>} Resolves when the download counts as started.
 */
async function downloadAndSettle(file) {
  downloadFile(file);
  await new Promise((resolve) => { setTimeout(resolve, DOWNLOAD_SETTLE_MS); });
}

/**
 * Downloads a file without offering the share sheet: on Android this is the
 * only way a file reaches the phone's own storage.
 *
 * @param {File} file - The file to download. Its name is the suggested filename.
 * @returns {Promise<SHARE_OUTCOME>} SHARE_OUTCOME.DOWNLOADED, once the download
 *   counts as started (DOWNLOAD_SETTLE_MS after the link click).
 * @throws {Error} When the browser cannot make a download link for the file.
 * @remarks Call it inside a tap: iOS asks before a download that does not
 * follow one.
 * @example
 * await downloadFileToDevice(new File([blob], 'Lake_S-1.jpg', { type: 'image/jpeg' }));
 */
export async function downloadFileToDevice(file) {
  await downloadAndSettle(file);
  return SHARE_OUTCOME.DOWNLOADED;
}

/**
 * Shares a file through the Web Share API, or downloads it when the browser
 * cannot share it.
 *
 * @param {File} file - The file to hand over. Its name is the suggested filename.
 * @param {{ downloadIfRefused?: boolean }} [options] - downloadIfRefused
 *   (default true): download the file when the browser refuses the share.
 *   False returns SHARE_OUTCOME.REFUSED instead, so the caller can ask the
 *   user for a tap and share again.
 * @returns {Promise<SHARE_OUTCOME>} What happened to the file. Resolves when
 *   the share sheet closes or the download starts.
 * @throws {DOMException} Any navigator.share failure other than AbortError
 *   (sheet closed) and NotAllowedError (share refused).
 * @remarks Chrome Android says canShare is true for .db and .json files, then
 * share() rejects them with NotAllowedError. iOS rejects a share that does not
 * follow a user tap with the same error. A download resolves
 * DOWNLOAD_SETTLE_MS after the link click, so a caller that changes route next
 * does not cancel it in Safari.
 * @example
 * const outcome = await shareOrDownloadFile(new File(['a,b\n1,2'], 'samples.csv', { type: 'text/csv' }));
 * if (outcome === SHARE_OUTCOME.REFUSED_DOWNLOADED) showWhereTheFileWent();
 */
export async function shareOrDownloadFile(file, { downloadIfRefused = true } = {}) {
  if (typeof navigator.canShare !== 'function' || !navigator.canShare({ files: [file] })) {
    await downloadAndSettle(file);
    return SHARE_OUTCOME.DOWNLOADED;
  }
  try {
    await navigator.share({ files: [file] });
    return SHARE_OUTCOME.SHARED;
  } catch (err) {
    if (err?.name === 'AbortError') return SHARE_OUTCOME.DISMISSED;
    if (err?.name !== 'NotAllowedError') throw err;
  }
  if (!downloadIfRefused) return SHARE_OUTCOME.REFUSED;
  await downloadAndSettle(file);
  return SHARE_OUTCOME.REFUSED_DOWNLOADED;
}
