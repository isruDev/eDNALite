// Site photos: capture with the device camera and save to the device.
import { sanitizeFilename, replaceUnsafeFilenameChars } from './util.js';
import { shareOrDownloadFile } from './file-share.js';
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
 * Saves a photo to the device: share sheet when available, otherwise a download.
 *
 * @param {File} file - The photo file to save.
 * @param {{ downloadIfRefused?: boolean }} [options] - Passed to
 *   shareOrDownloadFile. Omit to download the photo when the share is refused.
 * @returns {Promise<import('./file-share.js').SHARE_OUTCOME>} What happened
 *   to the photo. Resolves when the share sheet closes or the download starts.
 * @throws {DOMException} Any share failure that shareOrDownloadFile does not handle.
 * @example
 * const outcome = await savePhotoToDevice(photo, { downloadIfRefused: false });
 */
export async function savePhotoToDevice(file, options) {
  return shareOrDownloadFile(file, options);
}
