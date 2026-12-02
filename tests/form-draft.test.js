import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { saveDraft, readDraft, clearDraft, DRAFT_MAX_AGE_MS } from '../js/form-draft.js';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('form drafts', () => {
  it('keeps one draft per route and reads it back', () => {
    saveDraft('#/project/p1/scan', { sampleId: 'S-1', metadata: { site: 'North' } });
    saveDraft('#/project/new', { title: 'Lake' });
    expect(readDraft('#/project/p1/scan')).toEqual({ sampleId: 'S-1', metadata: { site: 'North' } });
    expect(readDraft('#/project/new')).toEqual({ title: 'Lake' });
    expect(readDraft('#/project/p2/scan')).toBeNull();
  });

  it('survives a page reload: it is in localStorage', () => {
    saveDraft('#/sample/s1/edit', { scannedAt: '2026-06-12T09:14' });
    expect(localStorage.getItem('edna-form-drafts')).toContain('2026-06-12T09:14');
  });

  it('clearDraft removes only the draft of that route', () => {
    saveDraft('#/a', { n: 1 });
    saveDraft('#/b', { n: 2 });
    clearDraft('#/a');
    expect(readDraft('#/a')).toBeNull();
    expect(readDraft('#/b')).toEqual({ n: 2 });
  });

  it('drops drafts older than the maximum age', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 1));
    saveDraft('#/a', { n: 1 });
    vi.setSystemTime(new Date(Date.now() + DRAFT_MAX_AGE_MS + 1));
    expect(readDraft('#/a')).toBeNull();
  });

  it('reads damaged storage as no draft', () => {
    localStorage.setItem('edna-form-drafts', '{not json');
    expect(readDraft('#/a')).toBeNull();
    saveDraft('#/a', { n: 1 });
    expect(readDraft('#/a')).toEqual({ n: 1 });
  });

  it('does not throw when storage is unavailable (private browsing)', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('denied', 'SecurityError'); });
    expect(() => saveDraft('#/a', { n: 1 })).not.toThrow();
    expect(readDraft('#/a')).toBeNull();
    expect(() => clearDraft('#/a')).not.toThrow();
  });
});
