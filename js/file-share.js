// js/file-share.js
// Hands a file to the user: the OS share sheet when it accepts files,
// otherwise a browser download.

/**
 * Shares a file through the Web Share API, or downloads it when the browser
 * cannot share files.
 *
 * @param {File} file - The file to hand over. Its name is the suggested filename.
 * @returns {Promise<void>} Resolves when the share sheet closes or the download starts.
 * @throws {Error} Any navigator.share failure other than the user closing the share sheet.
 * @remarks Closing the share sheet (AbortError) counts as done, not as an
 * error. The download uses a temporary object URL and an `<a download>` click.
 * @example
 * await shareOrDownloadFile(new File(['a,b\n1,2'], 'samples.csv', { type: 'text/csv' }));
 */
export async function shareOrDownloadFile(file) {
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      throw err;
    }
    return;
  }

  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.name;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
