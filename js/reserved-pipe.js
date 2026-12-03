// The reserved pipe rule: "|" separates misc_param entries in every export,
// so the app owns that character. Any "|" (or its full-width form "｜") that
// enters the app, by any route, is stored and exported as "/".
// js/pipe-guard.js applies the rule to what the user types; js/db.js applies
// it to every save; js/export-terms.js and js/export.js apply it to every
// exported cell. docs/data-dictionary.md states the rule for readers.

/** The characters the app reserves: ASCII "|" (U+007C) and full-width "｜" (U+FF5C). */
export const RESERVED_PIPE_CHARS = Object.freeze(['|', '｜']);

/** The character that takes the place of a reserved pipe. */
export const PIPE_REPLACEMENT = '/';

/** Matches every reserved pipe character. */
const RESERVED_PIPE = /[|｜]/g;

/** Tests for a reserved pipe character (no g flag, so test() keeps no state). */
const HAS_RESERVED_PIPE = /[|｜]/;

/**
 * Replaces every reserved pipe character in a string with "/".
 *
 * @template T
 * @param {T} value - Any value; only strings are changed.
 * @returns {T} For a string: the string with "|" and "｜" as "/", the same
 *   length as the input. Any other value is returned unchanged.
 * @remarks Each reserved character is one UTF-16 code unit, as is "/", so a
 * caret or selection index into the input is still valid in the output.
 * @example
 * sanitizePipes('Lake | North ｜ 2'); // 'Lake / North / 2'
 */
export function sanitizePipes(value) {
  if (typeof value !== 'string') return value;
  return /** @type {T} */ (/** @type {unknown} */ (value.replace(RESERVED_PIPE, PIPE_REPLACEMENT)));
}

/**
 * Tests whether a value is a string that holds a reserved pipe character.
 *
 * @param {unknown} value - Any value.
 * @returns {boolean} True for a string with "|" or "｜"; false otherwise.
 * @example
 * hasReservedPipe('a|b'); // true
 */
export function hasReservedPipe(value) {
  return typeof value === 'string' && HAS_RESERVED_PIPE.test(value);
}

/**
 * Tests whether a value is a plain object (an object literal or JSON object).
 *
 * @param {unknown} value - Any value.
 * @returns {value is Record<string, unknown>} True for objects whose prototype
 *   is Object.prototype or null.
 */
function isPlainObject(value) {
  if (typeof value !== 'object' || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Returns a copy of a value with every reserved pipe replaced in every string,
 * at any depth, in object keys as well as values.
 *
 * @template T
 * @param {T} value - A string, array, plain object, or any other value.
 * @returns {T} A new array or plain object for those types; the sanitized
 *   string for a string; any other value (number, boolean, null, Blob, Date)
 *   unchanged. The input is never changed.
 * @remarks Keys are sanitized too: metadata is stored under field keys, and a
 *   field key from an imported template may hold "|". Field definitions and
 *   metadata objects are sanitized the same way, so they stay matched.
 * @example
 * sanitizeDeep({ title: 'A|B', fields: [{ label: 'x｜y' }] });
 * // { title: 'A/B', fields: [{ label: 'x/y' }] }
 */
export function sanitizeDeep(value) {
  if (typeof value === 'string') return sanitizePipes(value);
  if (Array.isArray(value)) return /** @type {T} */ (/** @type {unknown} */ (value.map((item) => sanitizeDeep(item))));
  if (!isPlainObject(value)) return value;
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    out[sanitizePipes(key)] = sanitizeDeep(item);
  }
  return /** @type {T} */ (/** @type {unknown} */ (out));
}
