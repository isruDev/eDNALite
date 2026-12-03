// Site photos: capture with the device camera, then download or share them.
import { sanitizeFilename, replaceUnsafeFilenameChars } from './util.js';
import { shareOrDownloadFile, downloadFileToDevice } from './file-share.js';
import { pickFile } from './ui.js';

/**
 * Filename extension for each image type a phone camera or photo picker returns.
 *
 * @type {Readonly<Record<string, string>>}
 */
const EXTENSIONS = Object.freeze({
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/webp': 'webp',
});

/**
 * Opens the device camera (or photo picker) and returns the picture, named
 * after the project and sample.
 *
 * @param {string} projectName - The project title.
 * @param {string} sampleId - The sample identifier.
 * @returns {Promise<File|null>} The photo as `<project>_<sampleId>.<ext>`, or
 *   null when the camera is closed without a photo.
 * @remarks Call it directly from a tap handler (see pickFile). The extension
 * follows the image type and is `jpg` for an unknown type. Characters that
 * file systems reject are replaced with underscores.
 * @example
 * const photo = await capturePhoto('River Study', 'S-001'); // File named 'River_Study_S-001.jpg'
 */
export async function capturePhoto(projectName, sampleId) {
  const original = await pickFile('image/*', { capture: 'environment' });
  if (!original) return null;

  const extension = EXTENSIONS[original.type] ?? 'jpg';
  const filename = `${sanitizeFilename(projectName)}_${replaceUnsafeFilenameChars(sampleId)}.${extension}`;
  return new File([original], filename, { type: original.type });
}

/**
 * Saves a photo to the phone as a download (Downloads folder). Not used on
 * iOS, where a download only opens a preview: askToSavePhoto shares there.
 *
 * @param {File} file - The photo file to save.
 * @returns {Promise<import('./file-share.js').SHARE_OUTCOME>} DOWNLOADED, once
 *   the download counts as started.
 * @throws {Error} When the browser cannot start the download.
 * @remarks Call it inside a tap. The Android share sheet has no
 * "save to this phone" target, so this is how a photo reaches the phone there.
 * @example
 * await downloadPhoto(photo);
 */
export async function downloadPhoto(file) {
  return downloadFileToDevice(file);
}

/**
 * Opens the share sheet with a photo, so the user can send it to an app or a person.
 *
 * @param {File} file - The photo file to share.
 * @returns {Promise<import('./file-share.js').SHARE_OUTCOME>} SHARED; DISMISSED
 *   when the sheet was closed; REFUSED when the phone refused the share;
 *   DOWNLOADED when the browser cannot share files and downloaded it instead.
 * @throws {DOMException} Any share failure that shareOrDownloadFile does not handle.
 * @remarks Call it inside a tap: iOS refuses a share that does not follow one.
 * A refused share is not downloaded, so the caller can offer the download.
 * @example
 * const outcome = await sharePhoto(photo);
 */
export async function sharePhoto(file) {
  return shareOrDownloadFile(file, { downloadIfRefused: false });
}
