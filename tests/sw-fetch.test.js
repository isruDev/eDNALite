// tests/sw-fetch.test.js
// The service worker's fetch handler: cache-first for the app's own files,
// and hands-off for requests to other sites.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SW_SOURCE = readFileSync(join(__dirname, '..', 'sw.js'), 'utf8');
const ORIGIN = 'https://example.org';

/**
 * Runs sw.js against a fake worker scope and returns its event handlers.
 *
 * @param {{ match: Function, put: Function }} cache - Fake Cache used by caches.open().
 * @param {Function} fetchImpl - Fake network fetch.
 * @returns {Record<string, (event: object) => void>} Handlers keyed by event name.
 */
function loadServiceWorker(cache, fetchImpl) {
  /** @type {Record<string, (event: object) => void>} */
  const handlers = {};
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type, handler) => { handlers[type] = handler; },
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn() },
  };
  const caches = { open: vi.fn().mockResolvedValue(cache) };
  new Function('self', 'caches', 'fetch', 'Response', SW_SOURCE)(self, caches, fetchImpl, Response);
  return handlers;
}

/**
 * Builds a fake FetchEvent.
 *
 * @param {string} url - Request URL.
 * @param {string} [method='GET'] - Request method.
 * @returns {{ request: { url: string, method: string }, respondWith: import('vitest').Mock }} The event.
 */
function fetchEvent(url, method = 'GET') {
  return { request: { url, method }, respondWith: vi.fn() };
}

describe('service worker fetch handler', () => {
  it('serves a cached app file without using the network', async () => {
    const cached = new Response('cached');
    const cache = { match: vi.fn().mockResolvedValue(cached), put: vi.fn() };
    const network = vi.fn();
    const event = fetchEvent(`${ORIGIN}/js/app.js`);

    loadServiceWorker(cache, network).fetch(event);

    expect(await event.respondWith.mock.calls[0][0]).toBe(cached);
    expect(network).not.toHaveBeenCalled();
  });

  it('fetches and caches an app file that is not cached yet', async () => {
    const cache = { match: vi.fn().mockResolvedValue(undefined), put: vi.fn() };
    const network = vi.fn().mockResolvedValue(new Response('fresh', { status: 200 }));
    const event = fetchEvent(`${ORIGIN}/extra.json`);

    loadServiceWorker(cache, network).fetch(event);

    expect(await (await event.respondWith.mock.calls[0][0]).text()).toBe('fresh');
    expect(cache.put).toHaveBeenCalledTimes(1);
  });

  it('answers 503 when an app file is not cached and the network is down', async () => {
    const cache = { match: vi.fn().mockResolvedValue(undefined), put: vi.fn() };
    const network = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    const event = fetchEvent(`${ORIGIN}/extra.json`);

    loadServiceWorker(cache, network).fetch(event);

    expect((await event.respondWith.mock.calls[0][0]).status).toBe(503);
  });

  it('leaves requests to other sites to the browser, so their responses are never cached', () => {
    const cache = { match: vi.fn(), put: vi.fn() };
    const event = fetchEvent('https://api.github.com/repos/owner/repo/commits?per_page=50');

    loadServiceWorker(cache, vi.fn()).fetch(event);

    expect(event.respondWith).not.toHaveBeenCalled();
  });

  it('leaves non-GET requests to the browser', () => {
    const cache = { match: vi.fn(), put: vi.fn() };
    const event = fetchEvent(`${ORIGIN}/upload`, 'POST');

    loadServiceWorker(cache, vi.fn()).fetch(event);

    expect(event.respondWith).not.toHaveBeenCalled();
  });
});
