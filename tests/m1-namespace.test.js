import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { initDB } from '../js/db.js';

// The v1 build served at isru.dev/ednalite/v1/ shares one origin with v2.
// These names keep v1's data and offline cache apart from v2's.

const ROOT = process.cwd();
const SW_SOURCE = readFileSync(join(ROOT, 'sw.js'), 'utf8');

/**
 * Runs sw.js against a fake service worker global and returns its handlers.
 *
 * @param {string[]} cacheNames - Names the fake Cache Storage reports as present.
 * @returns {{ handlers: Record<string, Function>, deleted: string[] }} The registered
 *   event handlers by type, and a live list of cache names passed to caches.delete.
 * @remarks sw.js is a classic worker script, so it is evaluated with new Function
 * and receives `self` and `caches` as parameters instead of globals.
 */
function loadServiceWorker(cacheNames) {
  /** @type {Record<string, Function>} */
  const handlers = {};
  /** @type {string[]} */
  const deleted = [];
  const self = {
    addEventListener: (type, handler) => { handlers[type] = handler; },
    skipWaiting: () => Promise.resolve(),
    clients: { claim: () => Promise.resolve() },
  };
  const caches = {
    keys: () => Promise.resolve([...cacheNames]),
    delete: (name) => { deleted.push(name); return Promise.resolve(true); },
    open: () => Promise.resolve({ addAll: () => Promise.resolve() }),
  };
  new Function('self', 'caches', SW_SOURCE)(self, caches);
  return { handlers, deleted };
}

/**
 * Fires the activate handler and waits for the promise it passes to waitUntil.
 *
 * @param {Function} activate - The sw.js activate handler.
 * @returns {Promise<void>} Resolves when the activation work is done.
 */
async function runActivate(activate) {
  /** @type {Promise<unknown>[]} */
  const pending = [];
  activate({ waitUntil: (promise) => pending.push(promise) });
  await Promise.all(pending);
}

describe('v1 storage namespace (ednalite-m1)', () => {
  it('names the cache ednalite-m1-N', () => {
    expect(SW_SOURCE).toMatch(/const CACHE_NAME = 'ednalite-m1-\d+';/);
  });

  it('activate deletes only older ednalite-m1- caches', async () => {
    const current = SW_SOURCE.match(/const CACHE_NAME = '([^']+)';/)[1];
    const { handlers, deleted } = loadServiceWorker([
      current, 'ednalite-m1-0', 'ednalite-v35', 'edna-logger-v2', 'other-project-v1',
    ]);
    await runActivate(handlers.activate);
    expect(deleted).toEqual(['ednalite-m1-0']);
  });

  it('opens the IndexedDB database ednalite-m1 by default', async () => {
    const db = await initDB();
    expect(db.name).toBe('ednalite-m1');
    db.close();
  });

  it('labels the installed app "eDNALite 1"', () => {
    const manifest = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));
    expect(manifest.name).toBe('eDNALite 1');
    expect(manifest.short_name).toBe('eDNALite 1');
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="eDNALite 1" />');
  });
});
