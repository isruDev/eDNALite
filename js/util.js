// js/util.js
// Text formatting shared across modules: filenames and coordinates.

/**
 * Sanitizes a string for use as a filename by replacing non-alphanumeric
 * characters with underscores and collapsing consecutive underscores.
 *
 * @param {string} name - Raw string to sanitize.
 * @returns {string} Filename-safe version of the input.
 * @example
 * sanitizeFilename('River Study #1 (2026)'); // "River_Study_1_2026"
 */
export function sanitizeFilename(name) {
  return name
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

/**
 * Formats a GPS fix for display.
 *
 * @param {number} latitude - Latitude in decimal degrees.
 * @param {number} longitude - Longitude in decimal degrees.
 * @param {number} accuracy - Horizontal accuracy in meters.
 * @returns {string} Coordinates to 6 decimal places and the accuracy rounded to a whole meter.
 * @example
 * formatCoordinates(44.5653, -76.3247, 5.6); // 'Lat: 44.565300, Lon: -76.324700 (+-6m)'
 */
export function formatCoordinates(latitude, longitude, accuracy) {
  return `Lat: ${latitude.toFixed(6)}, Lon: ${longitude.toFixed(6)} (+-${Math.round(accuracy)}m)`;
}
