// Service worker: precaches the whole app so it runs offline, and serves it cache-first.
// A changed file reaches installed clients only when CACHE_NAME changes (npm run hotfix).

const CACHE_NAME = 'ednalite-v42';

/**
 * Name prefixes of this app's caches, current and earlier. Cache Storage is
 * shared by every app on the origin, so only these caches are ever deleted.
 */
const OWN_CACHE_PREFIXES = ['ednalite-v', 'edna-logger-v'];

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/app.js',
  './js/db.js',
  './js/ui.js',
  './js/sw-update.js',
  './js/update-banner.js',
  './js/unsaved-input.js',
  './js/form-draft.js',
  './js/gps.js',
  './js/scanner.js',
  './js/export.js',
  './js/export-terms.js',
  './js/vocabularies.js',
  './js/gps-pill.js',
  './js/photo.js',
  './js/file-share.js',
  './js/platform.js',
  './js/browser-detect.js',
  './js/browser-guides.js',
  './js/util.js',
  './js/reserved-pipe.js',
  './js/pipe-guard.js',
  './js/visual-viewport.js',
  './js/keep-in-view.js',
  './js/templates.js',
  './js/field-model.js',
  './js/edit-log.js',
  './js/template-share.js',
  './js/backup.js',
  './js/backup-status.js',
  './js/storage-health.js',
  './js/modal-history.js',
  './js/views/metadata-inputs.js',
  './js/views/template-actions.js',
  './js/views/home.js',
  './js/views/project-form.js',
  './js/views/project-dashboard.js',
  './js/views/sample-entry.js',
  './js/views/sample-detail.js',
  './js/views/export-dialog.js',
  './js/views/file-handover.js',
  './js/views/choice-dialog.js',
  './js/views/backup-dialogs.js',
  './js/views/backup-banner.js',
  './js/views/unsaved-guard.js',
  './js/views/more-modal.js',
  './js/views/confirm-dialog.js',
  './js/views/offline-guide.js',
  './js/views/about.js',
  './js/views/settings.js',
  './js/views/changelog.js',
  './lib/idb.js',
  './lib/html5-qrcode.min.js',
  './lib/papaparse.min.js',
  './lib/sql-wasm.js',
  './lib/sql-wasm.wasm',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

/** Waits before the 2nd, 3rd and 4th try of one file download, in ms. */
const RETRY_DELAYS_MS = [1000, 3000, 9000];

/**
 * Longest wait for one try, in ms. A stalled connection (weak signal, captive
 * portal) counts as a failed try, so an install ends after at most
 * 4 x 20 s + 13 s of waiting.
 */
const TRY_TIMEOUT_MS = 20000;

/** A cache that holds this page belongs to a version that can run the app. */
const APP_PAGE = './index.html';

/**
 * Tells whether a cache belongs to this app (any version).
 *
 * @param {string} name - Cache name.
 * @returns {boolean} True for names that start with one of OWN_CACHE_PREFIXES.
 */
function isOwnCache(name) {
  return OWN_CACHE_PREFIXES.some((prefix) => name.startsWith(prefix));
}

/**
 * Waits for a time.
 *
 * @param {number} ms - Time to wait, in ms.
 * @returns {Promise<void>} Resolves after ms.
 */
function wait(ms) {
  return new Promise((resolve) => { setTimeout(resolve, ms); });
}

/**
 * Downloads one file once, past the browser's HTTP cache.
 *
 * @param {string} url - Path from PRECACHE_ASSETS.
 * @returns {Promise<{ request: Request, response: Response }>} The request and its 200 response.
 * @throws {Error} When the network fails, the answer is not 200, or no answer comes within TRY_TIMEOUT_MS.
 * @remarks cache: 'reload' stops the HTTP cache from handing an outdated file to a new version.
 */
async function fetchOnce(url) {
  const request = new Request(url, { cache: 'reload' });
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${url}: no answer in ${TRY_TIMEOUT_MS} ms`)), TRY_TIMEOUT_MS);
  });
  try {
    const response = await Promise.race([fetch(request), timeout]);
    if (response.status !== 200) throw new Error(`${url}: HTTP ${response.status}`);
    return { request, response };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Downloads one file, trying again after each delay in RETRY_DELAYS_MS.
 *
 * @param {string} url - Path from PRECACHE_ASSETS.
 * @returns {Promise<{ request: Request, response: Response }>} The request and its 200 response.
 * @throws {Error} The last try's error when every try failed.
 */
async function fetchWithRetry(url) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fetchOnce(url);
    } catch (err) {
      if (attempt >= RETRY_DELAYS_MS.length) throw err;
      await wait(RETRY_DELAYS_MS[attempt]);
    }
  }
}

/**
 * Downloads every listed file with retries.
 *
 * @param {string[]} urls - Paths from PRECACHE_ASSETS.
 * @returns {Promise<{ fetched: Array<{ request: Request, response: Response }>, missing: string[] }>}
 *   The downloads that worked, and the paths that still failed after every try.
 */
async function fetchAll(urls) {
  const results = await Promise.allSettled(urls.map(fetchWithRetry));
  return {
    fetched: results.filter((r) => r.status === 'fulfilled').map((r) => r.value),
    missing: urls.filter((_, i) => results[i].status === 'rejected'),
  };
}

/**
 * Tells whether a version of this app that can run is already installed.
 *
 * @returns {Promise<boolean>} True when any of this app's caches holds APP_PAGE.
 */
async function hasInstalledVersion() {
  for (const name of (await caches.keys()).filter(isOwnCache)) {
    if (await (await caches.open(name)).match(APP_PAGE)) return true;
  }
  return false;
}

/**
 * Fills this version's cache for install.
 *
 * @returns {Promise<void>} Resolves when the cache is filled as far as allowed.
 * @throws {Error} When a file is still missing after every try and an older
 *   version is installed: nothing is written, the older version stays in
 *   charge, and the next update check (js/sw-update.js) installs again.
 * @remarks Everything is downloaded before anything is written, so a failed
 * update never leaves a half-filled cache. On a first install there is no
 * version to protect: the files that worked are kept and the missing ones
 * are added later (topUpPrecache, or the fetch handler on first use).
 */
async function precache() {
  const { fetched, missing } = await fetchAll(PRECACHE_ASSETS);
  if (missing.length > 0 && await hasInstalledVersion()) {
    throw new Error(`Update not installed, files missing: ${missing.join(', ')}. The installed version stays in use.`);
  }
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(fetched.map(({ request, response }) => cache.put(request, response)));
  if (missing.length > 0) console.warn('[sw] Offline files missing, fetched later:', missing);
}

/** The top-up that is running, so two requests do not download the same files. */
let topUpRun = null;

/**
 * Downloads the PRECACHE_ASSETS files that this version's cache lacks.
 *
 * @returns {Promise<string[]>} Paths still missing afterwards; empty when offline mode is complete.
 * @remarks Only a first install can leave files out (see precache). A call
 * while a top-up runs gets the running one.
 */
function topUpPrecache() {
  topUpRun ??= (async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await Promise.all(PRECACHE_ASSETS.map((url) => cache.match(url)));
    const absent = PRECACHE_ASSETS.filter((_, i) => !cached[i]);
    if (absent.length === 0) return [];
    const { fetched, missing } = await fetchAll(absent);
    await Promise.all(fetched.map(({ request, response }) => cache.put(request, response)));
    return missing;
  })().finally(() => { topUpRun = null; });
  return topUpRun;
}

/**
 * Runs a top-up and logs a failure instead of letting it escape.
 *
 * @returns {Promise<void>} Resolves when the top-up ended.
 */
function topUpQuietly() {
  return topUpPrecache().then(
    (missing) => { if (missing.length > 0) console.warn('[sw] Offline files still missing:', missing); },
    (err) => console.warn('[sw] Offline file top-up failed:', err)
  );
}

/**
 * Install: precache the assets (see precache), then activate without waiting
 * for open pages to close.
 *
 * @param {ExtendableEvent} event - The install lifecycle event.
 * @returns {void}
 */
self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

/**
 * Activate: delete the caches of earlier versions, then take control of open
 * pages, then fetch offline files a first install could not get.
 *
 * @param {ExtendableEvent} event - The activate lifecycle event.
 * @returns {void}
 * @remarks The top-up is not part of waitUntil: the browser holds every page
 * request until activation ends, and retries can take a minute. If the
 * browser stops the worker first, the next app start asks again
 * (PRECACHE_TOP_UP from js/sw-update.js).
 */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(
        names
          .filter((name) => name !== CACHE_NAME && isOwnCache(name))
          .map((name) => caches.delete(name))
      ))
      .then(() => self.clients.claim())
      .then(() => { topUpQuietly(); })
  );
});

/**
 * Message from a page (js/sw-update.js): SKIP_WAITING makes a waiting worker
 * take over now; PRECACHE_TOP_UP fetches offline files the cache lacks.
 *
 * @param {ExtendableMessageEvent} event - The message event.
 * @returns {void}
 * @remarks install already calls skipWaiting(); SKIP_WAITING covers a worker
 * that is still waiting, for example one installed while the old page was frozen.
 */
self.addEventListener('message', (event) => {
  const type = event.data && event.data.type;
  if (type === 'SKIP_WAITING') self.skipWaiting();
  if (type === 'PRECACHE_TOP_UP') event.waitUntil(topUpQuietly());
});

/**
 * Fetch: answer same-origin GET requests from the cache, falling back to the network.
 *
 * @param {FetchEvent} event - The fetch event.
 * @returns {void}
 * @remarks Only this version's cache is read, so a page load after an update
 * always gets this version's index.html. Page loads (mode 'navigate') ignore
 * the query string, so './?source=x' still gets the precached page instead of
 * a possibly stale copy from the browser's HTTP cache. A file fetched from the
 * network is added to the cache when the response is 200. Non-GET requests and
 * requests to other sites (the changelog's GitHub API call) are left to the
 * browser and never cached.
 */
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  if (new URL(event.request.url).origin !== self.location.origin) return;

  const matchOptions = event.request.mode === 'navigate' ? { ignoreSearch: true } : undefined;
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(event.request, matchOptions);
      if (cached) return cached;

      try {
        const response = await fetch(event.request);
        if (response.status === 200) {
          // A full cache must not fail the request: the response is still usable.
          event.waitUntil(cache.put(event.request, response.clone()).catch(() => {}));
        }
        return response;
      } catch {
        // Offline and not cached. Every file the app loads is precached, so
        // only requests for files outside PRECACHE_ASSETS end here.
        return new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
      }
    })
  );
});
