// Text formatting shared across modules: filenames, coordinates, and times.

/** A stored local time: YYYY-MM-DDTHH:MM with optional :SS. */
export const LOCAL_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/** A UTC offset as stored with a sample: "+HH:MM" or "-HH:MM". */
export const UTC_OFFSET = /^[+-]\d{2}:\d{2}$/;

/**
 * Pads a date part to two digits.
 *
 * @param {number} n - Month, day, hour, minute, or second.
 * @returns {string} Two-digit text.
 * @example
 * pad2(7); // '07'
 */
export function pad2(n) {
  return String(n).padStart(2, '0');
}

/**
 * Reads a stored local time as a Date in the device time zone.
 *
 * @param {string|undefined|null} localTime - "YYYY-MM-DDTHH:MM" with optional ":SS".
 * @returns {Date|null} The time, or null when the text is not a local time.
 * @example
 * parseLocalTime('2026-06-12T09:14'); // Date for 09:14 on June 12 in the device zone
 */
export function parseLocalTime(localTime) {
  const match = typeof localTime === 'string' ? LOCAL_TIME.exec(localTime) : null;
  if (!match) return null;
  const date = new Date(+match[1], +match[2] - 1, +match[3], +match[4], +match[5], +(match[6] ?? 0));
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Formats the UTC offset a Date has in the device time zone.
 *
 * @param {Date} date - The moment to read the offset at.
 * @returns {string} "+HH:MM" or "-HH:MM", for example "-04:00" in Toronto in June.
 * @example
 * formatUtcOffset(new Date()); // '-05:00' in Toronto in January
 */
export function formatUtcOffset(date) {
  const offset = -date.getTimezoneOffset();
  const abs = Math.abs(offset);
  return `${offset < 0 ? '-' : '+'}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
}

/**
 * Gives the UTC offset of the device time zone at a stored local time, for
 * storing with a sample when it is saved.
 *
 * @param {string|undefined|null} localTime - "YYYY-MM-DDTHH:MM" with optional ":SS".
 * @returns {string|null} "+HH:MM" or "-HH:MM", or null when the text is not a local time.
 * @remarks Uses the offset on that date, so a sample dated in winter gets the
 * winter offset even when it is saved in summer.
 * @example
 * utcOffsetAt('2026-06-12T09:14'); // '-04:00' in Toronto
 */
export function utcOffsetAt(localTime) {
  const date = parseLocalTime(localTime);
  return date ? formatUtcOffset(date) : null;
}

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
