// The service worker's install and activate handlers: how a new version of
// the app replaces the old one.
import { describe, it, expect, vi } from 'vitest';
import { loadServiceWorker, lifecycleEvent } from './support/service-worker.js';

describe('service worker install', () => {
  it('precaches every asset straight from the network, then takes over without waiting', async () => {
    const cache = { addAll: vi.fn().mockResolvedValue(undefined) };
    const { handlers, self, caches } = loadServiceWorker({ cache });
    const event = lifecycleEvent();

    handlers.install(event);
    await event.done();

    expect(caches.open).toHaveBeenCalledWith(expect.stringMatching(/^ednalite-v\d+$/));
    const requests = cache.addAll.mock.calls[0][0];
    expect(requests.map((r) => r.url)).toEqual(expect.arrayContaining(['./', './index.html', './js/app.js', './lib/sql-wasm.wasm']));
    expect(requests.every((r) => r.cache === 'reload')).toBe(true);
    expect(self.skipWaiting).toHaveBeenCalledTimes(1);
  });

  it('fails the install, leaving the old version in charge, when an asset cannot be fetched', async () => {
    const cache = { addAll: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')) };
    const { handlers, self } = loadServiceWorker({ cache });
    const event = lifecycleEvent();

    handlers.install(event);

    await expect(event.done()).rejects.toThrow('Failed to fetch');
    expect(self.skipWaiting).not.toHaveBeenCalled();
  });
});

describe('service worker activate', () => {
  it('deletes the caches of earlier app versions and keeps the current one', async () => {
    const current = await currentCacheName();
    const { handlers, caches } = loadServiceWorker({ cacheNames: ['edna-logger-v31', 'ednalite-v1', current] });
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
});

/**
 * Reads the cache name the worker uses by running its install handler.
 *
 * @returns {Promise<string>} The current CACHE_NAME.
 */
async function currentCacheName() {
  const { handlers, caches } = loadServiceWorker({ cache: { addAll: vi.fn().mockResolvedValue(undefined) } });
  const event = lifecycleEvent();
  handlers.install(event);
  await event.done();
  return caches.open.mock.calls[0][0];
}
