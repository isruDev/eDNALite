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
 * Evaluates sw.js and returns its event handlers together with the fakes it ran against.
 *
 * @param {Object} [fakes={}] - Replacements for the worker's globals.
 * @param {{ match?: Function, put?: Function, addAll?: Function }} [fakes.cache] - Cache returned by caches.open().
 * @param {string[]} [fakes.cacheNames] - Names returned by caches.keys().
 * @param {Function} [fakes.fetch] - Network fetch.
 * @returns {{ handlers: Record<string, (event: object) => void>, self: object, caches: object }}
 *   Handlers keyed by event name, the fake worker scope, and the fake CacheStorage.
 * @example
 * const { handlers } = loadServiceWorker({ cache: { match: vi.fn(), put: vi.fn() } });
 * handlers.fetch(fetchEvent('https://example.org/js/app.js'));
 */
export function loadServiceWorker({ cache = {}, cacheNames = [], fetch = vi.fn() } = {}) {
  /** @type {Record<string, (event: object) => void>} */
  const handlers = {};
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type, handler) => { handlers[type] = handler; },
    skipWaiting: vi.fn().mockResolvedValue(undefined),
    clients: { claim: vi.fn().mockResolvedValue(undefined) },
  };
  const caches = {
    open: vi.fn().mockResolvedValue(cache),
    keys: vi.fn().mockResolvedValue(cacheNames),
    delete: vi.fn().mockResolvedValue(true),
  };
  new Function('self', 'caches', 'fetch', 'Response', 'Request', SW_SOURCE)(self, caches, fetch, Response, FakeRequest);
  return { handlers, self, caches };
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
