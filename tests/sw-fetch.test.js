// The service worker's fetch handler: cache-first for the app's own files,
// and hands-off for requests to other sites.
import { describe, it, expect, vi } from 'vitest';
import { loadServiceWorker, fetchEvent, ORIGIN } from './support/service-worker.js';

describe('service worker fetch handler', () => {
  it('serves a cached app file without using the network', async () => {
    const cached = new Response('cached');
    const network = vi.fn();
    const event = fetchEvent(`${ORIGIN}/js/app.js`);

    loadServiceWorker({ cache: { match: vi.fn().mockResolvedValue(cached), put: vi.fn() }, fetch: network })
      .handlers.fetch(event);

    expect(await event.response()).toBe(cached);
    expect(network).not.toHaveBeenCalled();
  });

  it('fetches and caches an app file that is not cached yet', async () => {
    const cache = { match: vi.fn().mockResolvedValue(undefined), put: vi.fn().mockResolvedValue(undefined) };
    const network = vi.fn().mockResolvedValue(new Response('fresh', { status: 200 }));
    const event = fetchEvent(`${ORIGIN}/extra.json`);

    loadServiceWorker({ cache, fetch: network }).handlers.fetch(event);

    expect(await (await event.response()).text()).toBe('fresh');
    expect(cache.put).toHaveBeenCalledTimes(1);
    expect(cache.put.mock.calls[0][0]).toBe(event.request);
    expect(await cache.put.mock.calls[0][1].text()).toBe('fresh');
  });

  it('keeps the worker alive until the fetched file is stored', async () => {
    const stored = Promise.resolve();
    const cache = { match: vi.fn().mockResolvedValue(undefined), put: vi.fn().mockReturnValue(stored) };
    const event = fetchEvent(`${ORIGIN}/extra.json`);

    loadServiceWorker({ cache, fetch: vi.fn().mockResolvedValue(new Response('fresh')) }).handlers.fetch(event);
    await event.response();

    expect(event.waitUntil).toHaveBeenCalledTimes(1);
  });

  it('returns the fetched file when storing it fails', async () => {
    const cache = {
      match: vi.fn().mockResolvedValue(undefined),
      put: vi.fn().mockRejectedValue(new DOMException('full', 'QuotaExceededError')),
    };
    const event = fetchEvent(`${ORIGIN}/extra.json`);

    loadServiceWorker({ cache, fetch: vi.fn().mockResolvedValue(new Response('fresh')) }).handlers.fetch(event);

    expect(await (await event.response()).text()).toBe('fresh');
    await expect(event.waitUntil.mock.calls[0][0]).resolves.toBeUndefined();
  });

  it('returns an error response without caching it', async () => {
    const cache = { match: vi.fn().mockResolvedValue(undefined), put: vi.fn() };
    const network = vi.fn().mockResolvedValue(new Response('missing', { status: 404 }));
    const event = fetchEvent(`${ORIGIN}/nope.js`);

    loadServiceWorker({ cache, fetch: network }).handlers.fetch(event);

    expect((await event.response()).status).toBe(404);
    expect(cache.put).not.toHaveBeenCalled();
  });

  it('answers 503 when an app file is not cached and the network is down', async () => {
    const cache = { match: vi.fn().mockResolvedValue(undefined), put: vi.fn() };
    const network = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    const event = fetchEvent(`${ORIGIN}/extra.json`);

    loadServiceWorker({ cache, fetch: network }).handlers.fetch(event);

    expect((await event.response()).status).toBe(503);
  });

  it('leaves requests to other sites to the browser, so their responses are never cached', () => {
    const event = fetchEvent('https://api.github.com/repos/owner/repo/commits?per_page=50');

    loadServiceWorker().handlers.fetch(event);

    expect(event.respondWith).not.toHaveBeenCalled();
  });

  it('leaves non-GET requests to the browser', () => {
    const event = fetchEvent(`${ORIGIN}/upload`, 'POST');

    loadServiceWorker().handlers.fetch(event);

    expect(event.respondWith).not.toHaveBeenCalled();
  });
});
