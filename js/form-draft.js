// Drafts of half-filled forms, kept in localStorage per route, so a page
// reload (Android recreates the installed app on a dark/light switch) or a
// route change does not lose what the user typed.

/** localStorage key holding every draft, as { [hash]: { savedAt, data } }. */
const STORAGE_KEY = 'edna-form-drafts';

/** A draft older than this is dropped: one field week, then it is stale. */
export const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Reads every stored draft.
 *
 * @returns {Record<string, { savedAt: number, data: unknown }>} Drafts by route
 *   hash; {} when there are none or storage is unavailable or damaged.
 */
function readAll() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Writes every draft, or removes the key when there are none.
 *
 * @param {Record<string, { savedAt: number, data: unknown }>} drafts - Drafts by route hash.
 * @returns {void}
 * @remarks Storage that is full or blocked keeps no draft; the form itself
 * still works.
 */
function writeAll(drafts) {
  try {
    if (Object.keys(drafts).length === 0) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(drafts));
  } catch {
    // Not stored; see @remarks.
  }
}

/**
 * Stores the draft of the form shown at a route, replacing an older one.
 *
 * @param {string} hash - Route hash of the form, e.g. '#/project/abc/scan'.
 * @param {unknown} data - JSON-serialisable form state.
 * @returns {void}
 * @example
 * saveDraft('#/project/new', { title: 'Lake', fields: [] });
 */
export function saveDraft(hash, data) {
  const drafts = readAll();
  drafts[hash] = { savedAt: Date.now(), data };
  writeAll(drafts);
}

/**
 * Reads the draft of the form at a route.
 *
 * @param {string} hash - Route hash of the form.
 * @returns {unknown|null} The stored form state, or null when there is none,
 *   it is older than DRAFT_MAX_AGE_MS, or storage is unavailable.
 * @example
 * const draft = readDraft(window.location.hash);
 */
export function readDraft(hash) {
  const entry = readAll()[hash];
  if (!entry || typeof entry.savedAt !== 'number') return null;
  if (Date.now() - entry.savedAt > DRAFT_MAX_AGE_MS) {
    clearDraft(hash);
    return null;
  }
  return entry.data ?? null;
}

/**
 * Removes the draft of the form at a route (after a save or a discard).
 *
 * @param {string} hash - Route hash of the form.
 * @returns {void}
 * @example
 * clearDraft('#/project/new');
 */
export function clearDraft(hash) {
  const drafts = readAll();
  if (!(hash in drafts)) return;
  delete drafts[hash];
  writeAll(drafts);
}
