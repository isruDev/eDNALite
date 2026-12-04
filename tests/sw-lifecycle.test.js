// The service worker's install and activate handlers: how a new version of
// the app replaces the old one.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  loadServiceWorker, lifecycleEvent, fakeCacheStorage, precacheAssets, currentCacheName,
} from './support/service-worker.js';

const ASSETS = precacheAssets();
const CURRENT = currentCacheName();

/** A file that is not loaded at startup, so a test may fail it. */
const FLAKY = './lib/sql-wasm.wasm';

/**
 * Builds a fake network fetch that answers each request through a callback.
 *
 * @param {(url: string, tryNumber: number) => Response|Promise<Response>} answer - Gets the
 *   request URL and how often that URL was asked for so far (1 for the first try).
 * @returns {import('vitest').Mock} The fetch mock.
 */
function network(answer) {
  /** @type {Map<string, number>} */
  const tries = new Map();
  return vi.fn(async (request) => {
    const count = (tries.get(request.url) ?? 0) + 1;
    tries.set(request.url, count);
    return answer(request.url, count);
  });
}

/**
 * Answers 200 with the URL as the body.
 *
 * @param {string} url - Request URL.
 * @returns {Response} A 200 response.
 */
function ok(url) {
  return new Response(url, { status: 200 });
}

/**
 * Counts the fetches made for one URL.
 *
 * @param {import('vitest').Mock} fetch - The fetch mock.
 * @param {string} url - URL to count.
 * @returns {number} Number of fetches for url.
 */
function triesFor(fetch, url) {
  return fetch.mock.calls.filter(([request]) => request.url === url).length;
}

/**
 * Runs the install handler and lets every retry timer run out.
 *
 * @param {{ handlers: Record<string, (event: object) => void> }} worker - Loaded worker.
 * @returns {Promise<{ ok: boolean, error?: unknown }>} How the install ended.
 */
async function install(worker) {
  const event = lifecycleEvent();
  worker.handlers.install(event);
  const outcome = event.done().then(() => ({ ok: true }), (error) => ({ ok: false, error }));
  await vi.runAllTimersAsync();
  return outcome;
}

/**
 * Lists the URLs stored in one cache of a fake CacheStorage.
 *
 * @param {ReturnType<typeof fakeCacheStorage>} caches - The fake.
 * @param {string} name - Cache name.
 * @returns {string[]} Stored URLs; empty when the cache does not exist.
 */
function cachedUrls(caches, name) {
  return caches.store.get(name)?.urls() ?? [];
}

describe('service worker install', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('precaches every asset straight from the network, then takes over without waiting', async () => {
    const caches = fakeCacheStorage();
    const fetch = network(ok);
    const worker = loadServiceWorker({ caches, fetch });

    expect(await install(worker)).toEqual({ ok: true });

    expect(cachedUrls(caches, CURRENT)).toEqual(expect.arrayContaining(ASSETS));
    expect(cachedUrls(caches, CURRENT)).toHaveLength(ASSETS.length);
    expect(fetch.mock.calls.every(([request]) => request.cache === 'reload')).toBe(true);
    expect(worker.self.skipWaiting).toHaveBeenCalledTimes(1);
  });

  it('retries a file that answers 429, then completes with every file (update over an old version)', async () => {
    const caches = fakeCacheStorage({ 'ednalite-v1': ['./index.html'] });
    const fetch = network((url, n) => (url === FLAKY && n === 1 ? new Response('', { status: 429 }) : ok(url)));
    const worker = loadServiceWorker({ caches, fetch });

    expect(await install(worker)).toEqual({ ok: true });

    expect(triesFor(fetch, FLAKY)).toBe(2);
    expect(cachedUrls(caches, CURRENT)).toHaveLength(ASSETS.length);
    expect(worker.self.skipWaiting).toHaveBeenCalledTimes(1);
  });

  it('waits about 1 s, 3 s, then 9 s between tries of a failing file', async () => {
    const fetch = network((url) => {
      if (url === FLAKY) throw new TypeError('Failed to fetch');
      return ok(url);
    });
    const worker = loadServiceWorker({ caches: fakeCacheStorage(), fetch });
    const event = lifecycleEvent();
    worker.handlers.install(event);

    await vi.advanceTimersByTimeAsync(0);
    expect(triesFor(fetch, FLAKY)).toBe(1);
    await vi.advanceTimersByTimeAsync(999);
    expect(triesFor(fetch, FLAKY)).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(triesFor(fetch, FLAKY)).toBe(2);
    await vi.advanceTimersByTimeAsync(3000);
    expect(triesFor(fetch, FLAKY)).toBe(3);
    await vi.advanceTimersByTimeAsync(9000);
    expect(triesFor(fetch, FLAKY)).toBe(4);
    await event.done();
    expect(triesFor(fetch, FLAKY)).toBe(4);
  });

  it('first install: a file that always fails does not stop the install; the other files are kept', async () => {
    const caches = fakeCacheStorage();
    const fetch = network((url) => (url === FLAKY ? new Response('', { status: 503 }) : ok(url)));
    const worker = loadServiceWorker({ caches, fetch });

    expect(await install(worker)).toEqual({ ok: true });

    expect(cachedUrls(caches, CURRENT)).toEqual(ASSETS.filter((url) => url !== FLAKY));
    expect(worker.self.skipWaiting).toHaveBeenCalledTimes(1);
  });

  it('first install: a download that never answers counts as failed, so the install still ends', async () => {
    const caches = fakeCacheStorage();
    const fetch = network((url) => (url === FLAKY ? new Promise(() => {}) : ok(url)));
    const worker = loadServiceWorker({ caches, fetch });
    const event = lifecycleEvent();
    let ended = false;
    worker.handlers.install(event);
    event.done().then(() => { ended = true; });

    await vi.advanceTimersByTimeAsync(2 * 60 * 1000);

    expect(ended).toBe(true);
    expect(cachedUrls(caches, CURRENT)).toHaveLength(ASSETS.length - 1);
  });

  it('first install: caches of other apps and old caches without the app page do not count as a version', async () => {
    const caches = fakeCacheStorage({ 'other-app-v3': ['./index.html'], 'ednalite-v1': ['./css/style.css'] });
    const fetch = network((url) => (url === FLAKY ? new Response('', { status: 429 }) : ok(url)));
    const worker = loadServiceWorker({ caches, fetch });

    expect(await install(worker)).toEqual({ ok: true });
    expect(worker.self.skipWaiting).toHaveBeenCalledTimes(1);
  });

  it('update: a file that always fails fails the install and writes nothing, so the old version stays in charge', async () => {
    const caches = fakeCacheStorage({ 'ednalite-v1': ['./', './index.html'] });
    const fetch = network((url) => {
      if (url === FLAKY) throw new TypeError('Failed to fetch');
      return ok(url);
    });
    const worker = loadServiceWorker({ caches, fetch });

    const outcome = await install(worker);

    expect(outcome.ok).toBe(false);
    expect(String(outcome.error)).toContain(FLAKY);
    expect(triesFor(fetch, FLAKY)).toBe(4);
    expect(cachedUrls(caches, CURRENT)).toEqual([]);
    expect(cachedUrls(caches, 'ednalite-v1')).toEqual(['./', './index.html']);
    expect(worker.self.skipWaiting).not.toHaveBeenCalled();
  });

  it('first install: the missing file is fetched again once the worker is active', async () => {
    const caches = fakeCacheStorage();
    let networkUp = false;
    const fetch = network((url) => (url === FLAKY && !networkUp ? new Response('', { status: 429 }) : ok(url)));
    const worker = loadServiceWorker({ caches, fetch });
    await install(worker);
    expect(cachedUrls(caches, CURRENT)).not.toContain(FLAKY);

    networkUp = true;
    const activate = lifecycleEvent();
    worker.handlers.activate(activate);
    await activate.done();

    await vi.waitFor(() => expect(cachedUrls(caches, CURRENT)).toContain(FLAKY));
    expect(cachedUrls(caches, CURRENT)).toHaveLength(ASSETS.length);
  });
});

describe('service worker activate', () => {
  // These fakes have no cache contents, so the top-up after activation fails and warns.
  beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('deletes the caches of earlier app versions and keeps the current one', async () => {
    const { handlers, caches } = loadServiceWorker({ cacheNames: ['edna-logger-v31', 'ednalite-v1', CURRENT] });
    const event = lifecycleEvent();

    handlers.activate(event);
    await event.done();

    expect(caches.delete.mock.calls.map(([name]) => name)).toEqual(['edna-logger-v31', 'ednalite-v1']);
  });

  it('leaves the caches of other apps on the same origin alone', async () => {
    const { handlers, caches } = loadServiceWorker({ cacheNames: ['other-app-v3', 'workbox-precache'] });
    const event = lifecycleEvent();

    handlers.activate(event);
    await event.done();

    expect(caches.delete).not.toHaveBeenCalled();
  });

  it('takes control of open pages once the old caches are gone', async () => {
    const { handlers, self, caches } = loadServiceWorker({ cacheNames: ['ednalite-v1'] });
    const event = lifecycleEvent();

    handlers.activate(event);
    expect(self.clients.claim).not.toHaveBeenCalled();
    await event.done();

    expect(self.clients.claim).toHaveBeenCalledTimes(1);
    expect(caches.delete.mock.invocationCallOrder[0]).toBeLessThan(self.clients.claim.mock.invocationCallOrder[0]);
  });
});

describe('service worker messages', () => {
  it('takes over at once when a page reports it is waiting (SKIP_WAITING)', () => {
    const { handlers, self } = loadServiceWorker();
    handlers.message({ data: { type: 'SKIP_WAITING' } });
    expect(self.skipWaiting).toHaveBeenCalledTimes(1);
  });

  it('ignores other messages', () => {
    const { handlers, self } = loadServiceWorker();
    handlers.message({ data: 'hello' });
    handlers.message({ data: null });
    expect(self.skipWaiting).not.toHaveBeenCalled();
  });

  it('fetches only the missing offline files when a page asks (PRECACHE_TOP_UP)', async () => {
    const present = ASSETS.filter((url) => url !== FLAKY);
    const caches = fakeCacheStorage({ [CURRENT]: present });
    const fetch = network(ok);
    const { handlers } = loadServiceWorker({ caches, fetch });
    const event = { data: { type: 'PRECACHE_TOP_UP' }, ...lifecycleEvent() };

    handlers.message(event);
    await event.done();

    expect(fetch.mock.calls.map(([request]) => request.url)).toEqual([FLAKY]);
    expect(fetch.mock.calls[0][0].cache).toBe('reload');
    expect(cachedUrls(caches, CURRENT)).toHaveLength(ASSETS.length);
  });

  it('does nothing on the network when every offline file is already cached', async () => {
    const caches = fakeCacheStorage({ [CURRENT]: ASSETS });
    const fetch = network(ok);
    const { handlers } = loadServiceWorker({ caches, fetch });
    const event = { data: { type: 'PRECACHE_TOP_UP' }, ...lifecycleEvent() };

    handlers.message(event);
    await event.done();

    expect(fetch).not.toHaveBeenCalled();
  });
});
