// Text formatting shared across modules: filenames and coordinates.

/**
 * Reduces a title to letters, digits, and underscores for use in a filename.
 *
 * @param {string} name - Raw text, for example a project title.
 * @returns {string} The text with every run of other characters replaced by one
 *   underscore and no underscore at either end. '' when no letter or digit is left.
 * @remarks Letters and digits of every script are kept, so a non-English
 * title stays readable.
 * @example
 * sanitizeFilename('River Study #1 (2026)'); // 'River_Study_1_2026'
 * sanitizeFilename('Rivière Étude'); // 'Rivière_Étude'
 */
export function sanitizeFilename(name) {
  return name
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '_')
    .replace(/^_|_$/g, '');
}

/**
 * Replaces the characters that file systems reject, keeping the rest of the text.
 *
 * @param {string} text - Raw text, for example a scanned sample ID.
 * @returns {string} The text with every run of \ / : * ? " < > | ｜ and control
 *   characters replaced by one underscore. "｜" (full-width) is reserved by the
 *   app like "|" (js/reserved-pipe.js), so neither reaches a file name.
 * @remarks Gentler than sanitizeFilename: hyphens, dots, and spaces survive, so
 * a sample ID stays recognizable in a photo filename.
 * @example
 * replaceUnsafeFilenameChars('S-001/A'); // 'S-001_A'
 */
export function replaceUnsafeFilenameChars(text) {
  return text.replace(/[\\/:*?"<>|｜\u0000-\u001f]+/g, '_');
}

/**
 * Formats a GPS fix for display.
 *
 * @param {number} latitude - Latitude in decimal degrees.
 * @param {number} longitude - Longitude in decimal degrees.
 * @param {number} accuracy - Horizontal accuracy in meters.
 * @returns {string} Coordinates to 6 decimal places and the accuracy rounded to a whole meter.
 * @example
 * formatCoordinates(44.5653, -76.3247, 5.6); // 'Lat: 44.565300, Lon: -76.324700 (±6m)'
 */
export function formatCoordinates(latitude, longitude, accuracy) {
  return `Lat: ${latitude.toFixed(6)}, Lon: ${longitude.toFixed(6)} (±${Math.round(accuracy)}m)`;
}
