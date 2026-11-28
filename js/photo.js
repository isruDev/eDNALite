// js/photo.js
// Site photos: capture with the device camera and save to the device.
import { sanitizeFilename } from './util.js';
import { shareOrDownloadFile } from './file-share.js';

/**
 * Opens the device camera (or photo picker) and returns the picture, named
 * after the project and sample.
 *
 * @param {string} projectName - The project title. Sanitized for the filename.
 * @param {string} sampleId - The sample identifier.
 * @returns {Promise<File|null>} The photo as `<project>_<sampleId>.jpg`, or null when no file was chosen.
 * @remarks Browsers that do not report a cancelled picker leave the promise pending.
 * @example
 * const photo = await capturePhoto('River Study', 'S-001'); // File named 'River_Study_S-001.jpg'
 */
export function capturePhoto(projectName, sampleId) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.capture = 'environment';

    input.onchange = () => {
      if (!input.files || input.files.length === 0) {
        resolve(null);
        return;
      }

      const original = input.files[0];
      const filename = `${sanitizeFilename(projectName)}_${sampleId}.jpg`;
      const renamed = new File([original], filename, { type: original.type });
      resolve(renamed);
    };

    input.click();
  });
}

/**
 * Saves a photo to the device: share sheet when available, otherwise a download.
 *
 * @param {File} file - The photo file to save.
 * @returns {Promise<void>} Resolves when the share sheet closes or the download starts.
 * @throws {Error} Any share failure other than the user closing the share sheet.
 * @example
 * await savePhotoToDevice(photo);
 */
export async function savePhotoToDevice(file) {
  await shareOrDownloadFile(file);
}
