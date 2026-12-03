// Service worker: precaches the whole app so it runs offline, and serves it cache-first.
// A changed file reaches installed clients only when CACHE_NAME changes (npm run hotfix).

const CACHE_NAME = 'ednalite-v37';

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

/**
 * Install: precache every asset, then activate without waiting for open pages to close.
 *
 * @param {ExtendableEvent} event - The install lifecycle event.
 * @returns {void}
 * @remarks Assets are fetched with cache: 'reload' so the browser's HTTP cache
 * cannot hand an outdated file to a new version. If any asset fails, the
 * install fails and the previous version stays in charge.
 */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

/**
 * Activate: delete the caches of earlier versions, then take control of open pages.
 *
 * @param {ExtendableEvent} event - The activate lifecycle event.
 * @returns {void}
 */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(
        names
          .filter((name) => name !== CACHE_NAME && OWN_CACHE_PREFIXES.some((prefix) => name.startsWith(prefix)))
          .map((name) => caches.delete(name))
      ))
      .then(() => self.clients.claim())
  );
});

/**
 * Message: a page tells a waiting worker to take over now (js/sw-update.js).
 *
 * @param {ExtendableMessageEvent} event - The message event; data { type: 'SKIP_WAITING' } activates.
 * @returns {void}
 * @remarks install already calls skipWaiting(); this covers a worker that is
 * still waiting, for example one installed while the old page was frozen.
 */
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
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
