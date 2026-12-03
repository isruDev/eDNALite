// js/storage-health.js
// What the browser says about the app's storage: whether it keeps the data
// when the phone runs low on space, and how much space is left.

/**
 * The part of the Navigator interface read here, so tests can pass a stand-in.
 *
 * @typedef {{ storage?: { persisted?: () => Promise<boolean>, estimate?: () => Promise<{ quota?: number, usage?: number }> } }} StorageNavigator
 */

/**
 * Asks whether the browser keeps the app's data when the phone runs low on space.
 *
 * @param {StorageNavigator} [nav=navigator] - The navigator.
 * @returns {Promise<boolean|null>} True or false as the browser says; null
 *   when the browser has no Storage API or the call fails.
 * @example
 * if ((await isStoragePersisted()) !== true) showBackupBanner();
 */
export async function isStoragePersisted(nav = navigator) {
  if (typeof nav.storage?.persisted !== 'function') return null;
  try {
    return await nav.storage.persisted();
  } catch {
    return null;
  }
}

/**
 * Estimates how many more bytes the app may store.
 *
 * @param {StorageNavigator} [nav=navigator] - The navigator.
 * @returns {Promise<number|null>} Quota minus usage, at least 0; null when the
 *   browser cannot say.
 * @remarks Chrome lowers the quota when the disk is nearly full, so a small
 * number here means the phone is short of space and the browser may soon
 * clear data it was not asked to keep.
 * @example
 * const free = await estimateFreeBytes();
 */
export async function estimateFreeBytes(nav = navigator) {
  if (typeof nav.storage?.estimate !== 'function') return null;
  try {
    const { quota, usage } = await nav.storage.estimate();
    if (!Number.isFinite(quota) || !Number.isFinite(usage)) return null;
    return Math.max(0, quota - usage);
  } catch {
    return null;
  }
}
