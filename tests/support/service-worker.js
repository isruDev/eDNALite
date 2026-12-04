// Runs sw.js against a fake worker scope so its event handlers can be tested.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { vi } from 'vitest';

const SW_SOURCE = readFileSync(join(__dirname, '..', '..', 'sw.js'), 'utf8');

/** Origin the fake worker is served from. */
export const ORIGIN = 'https://example.org';

/**
 * Stand-in for the Request class: records the URL and options it was built with.
 */
class FakeRequest {
  /**
   * Creates a fake request.
   *
   * @param {string} url - Request URL, relative or absolute.
   * @param {{ cache?: string }} [init={}] - Request options.
   */
  constructor(url, init = {}) {
    this.url = url;
    this.cache = init.cache;
  }
}

/**
 * Returns the key a fake cache stores a request under: its URL as given.
 *
 * @param {string|{ url: string }} request - URL string or request object.
 * @returns {string} The URL.
 */
function cacheKey(request) {
  return typeof request === 'string' ? request : request.url;
}

/**
 * In-memory Cache keyed by request URL as given (no URL resolution).
 */
class FakeCache {
  /**
   * Creates a cache that already holds the given URLs.
   *
   * @param {string[]} [urls=[]] - URLs stored at the start, each with a small 200 response.
   */
  constructor(urls = []) {
    /** @type {Map<string, Response>} */
    this.entries = new Map(urls.map((url) => [url, new Response(url)]));
  }

  /**
   * Looks up a stored response.
   *
   * @param {string|{ url: string }} request - URL or request.
   * @returns {Promise<Response|undefined>} The stored response, or undefined.
   */
  async match(request) {
    return this.entries.get(cacheKey(request));
  }

  /**
   * Stores a response.
   *
   * @param {string|{ url: string }} request - URL or request.
   * @param {Response} response - Response to store.
   * @returns {Promise<void>}
   */
  async put(request, response) {
    this.entries.set(cacheKey(request), response);
  }

  /**
   * Lists the stored URLs.
   *
   * @returns {string[]} URLs in insertion order.
   */
  urls() {
    return [...this.entries.keys()];
  }
}

/**
 * Builds an in-memory CacheStorage whose caches remember what is put in them.
 *
 * @param {Record<string, string[]>} [initial={}] - Cache name to the URLs it holds at the start.
 * @returns {{ store: Map<string, FakeCache>, open: import('vitest').Mock, keys: import('vitest').Mock,
 *   delete: import('vitest').Mock }} The fake; store holds the caches by name.
 * @example
 * const caches = fakeCacheStorage({ 'ednalite-v1': ['./index.html'] });
 * loadServiceWorker({ caches });
 */
export function fakeCacheStorage(initial = {}) {
  const store = new Map(Object.entries(initial).map(([name, urls]) => [name, new FakeCache(urls)]));
  return {
    store,
    open: vi.fn(async (name) => {
      if (!store.has(name)) store.set(name, new FakeCache());
      return store.get(name);
    }),
    keys: vi.fn(async () => [...store.keys()]),
    delete: vi.fn(async (name) => store.delete(name)),
  };
}

/**
 * Evaluates sw.js and returns its event handlers together with the fakes it ran against.
 *
 * @param {Object} [fakes={}] - Replacements for the worker's globals.
 * @param {{ match?: Function, put?: Function }} [fakes.cache] - Cache returned by caches.open().
 * @param {string[]} [fakes.cacheNames] - Names returned by caches.keys().
 * @param {object} [fakes.caches] - Whole CacheStorage (see fakeCacheStorage); replaces cache and cacheNames.
 * @param {Function} [fakes.fetch] - Network fetch.
 * @returns {{ handlers: Record<string, (event: object) => void>, self: object, caches: object }}
 *   Handlers keyed by event name, the fake worker scope, and the fake CacheStorage.
 * @example
 * const { handlers } = loadServiceWorker({ cache: { match: vi.fn(), put: vi.fn() } });
 * handlers.fetch(fetchEvent('https://example.org/js/app.js'));
 */
export function loadServiceWorker({ cache = {}, cacheNames = [], caches: cacheStorage, fetch = vi.fn() } = {}) {
  /** @type {Record<string, (event: object) => void>} */
  const handlers = {};
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type, handler) => { handlers[type] = handler; },
    skipWaiting: vi.fn().mockResolvedValue(undefined),
    clients: { claim: vi.fn().mockResolvedValue(undefined) },
  };
  const caches = cacheStorage ?? {
    open: vi.fn().mockResolvedValue(cache),
    keys: vi.fn().mockResolvedValue(cacheNames),
    delete: vi.fn().mockResolvedValue(true),
  };
  new Function('self', 'caches', 'fetch', 'Response', 'Request', SW_SOURCE)(self, caches, fetch, Response, FakeRequest);
  return { handlers, self, caches };
}

/**
 * Reads the precache list from sw.js.
 *
 * @returns {string[]} PRECACHE_ASSETS, in order.
 */
export function precacheAssets() {
  const list = SW_SOURCE.match(/const PRECACHE_ASSETS = \[([\s\S]*?)\];/)[1];
  return [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

/**
 * Reads CACHE_NAME from sw.js.
 *
 * @returns {string} The current cache name, for example 'ednalite-v37'.
 */
export function currentCacheName() {
  return SW_SOURCE.match(/const CACHE_NAME = '([^']+)'/)[1];
}

/**
 * Builds a fake install or activate event.
 *
 * @returns {{ waitUntil: import('vitest').Mock, done: () => Promise<unknown> }} The event;
 *   done() returns the promise the handler passed to waitUntil.
 */
export function lifecycleEvent() {
  const waitUntil = vi.fn();
  return { waitUntil, done: () => waitUntil.mock.calls[0][0] };
}

/**
 * Builds a fake FetchEvent.
 *
 * @param {string} url - Request URL.
 * @param {string} [method='GET'] - Request method.
 * @param {string} [mode='cors'] - Request mode; 'navigate' for a page load.
 * @returns {{ request: { url: string, method: string, mode: string }, respondWith: import('vitest').Mock,
 *   waitUntil: import('vitest').Mock, response: () => Promise<Response> }} The event;
 *   response() returns what the handler passed to respondWith.
 */
export function fetchEvent(url, method = 'GET', mode = 'cors') {
  const respondWith = vi.fn();
  return {
    request: { url, method, mode },
    respondWith,
    waitUntil: vi.fn(),
    response: () => respondWith.mock.calls[0][0],
  };
}
