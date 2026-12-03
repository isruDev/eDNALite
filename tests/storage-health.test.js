import { describe, it, expect } from 'vitest';
import { isStoragePersisted, estimateFreeBytes } from '../js/storage-health.js';

describe('isStoragePersisted', () => {
  it('returns what the browser says', async () => {
    expect(await isStoragePersisted({ storage: { persisted: async () => true } })).toBe(true);
    expect(await isStoragePersisted({ storage: { persisted: async () => false } })).toBe(false);
  });

  it('returns null without a Storage API or when the call fails', async () => {
    expect(await isStoragePersisted({})).toBeNull();
    expect(await isStoragePersisted({ storage: { persisted: async () => { throw new Error('x'); } } })).toBeNull();
  });
});

describe('estimateFreeBytes', () => {
  it('returns quota minus usage', async () => {
    const nav = { storage: { estimate: async () => ({ quota: 300, usage: 120 }) } };
    expect(await estimateFreeBytes(nav)).toBe(180);
  });

  it('returns null when the browser cannot say', async () => {
    expect(await estimateFreeBytes({})).toBeNull();
    expect(await estimateFreeBytes({ storage: { estimate: async () => ({}) } })).toBeNull();
    expect(await estimateFreeBytes({ storage: { estimate: async () => { throw new Error('x'); } } })).toBeNull();
  });

  it('never returns less than 0', async () => {
    expect(await estimateFreeBytes({ storage: { estimate: async () => ({ quota: 10, usage: 20 }) } })).toBe(0);
  });
});
