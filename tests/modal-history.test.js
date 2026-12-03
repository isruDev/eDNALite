// tests/modal-history.test.js
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { installFakeHistory } from './support/fake-history.js';
import {
  openModalEntry,
  closeModalEntry,
  goToRoute,
  dropStaleModalEntries,
  resetModalHistory,
} from '../js/modal-history.js';

/** @type {ReturnType<typeof installFakeHistory>} */
let fake;

beforeEach(async () => {
  window.location.hash = '#/project/p1';
  await new Promise((resolve) => setTimeout(resolve, 0));
  fake = installFakeHistory();
});

afterEach(() => {
  resetModalHistory();
  vi.restoreAllMocks();
});

describe('openModalEntry', () => {
  it('adds one history entry for the open modal', () => {
    openModalEntry(vi.fn());
    expect(fake.entries).toHaveLength(2);
    expect(fake.index()).toBe(1);
  });
});

describe('device Back', () => {
  it('closes only the top modal and keeps the page', async () => {
    const lower = vi.fn();
    const upper = vi.fn();
    openModalEntry(lower);
    openModalEntry(upper);

    await fake.userBack();

    expect(upper).toHaveBeenCalledTimes(1);
    expect(lower).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('#/project/p1');

    await fake.userBack();
    expect(lower).toHaveBeenCalledTimes(1);
    expect(fake.index()).toBe(0);
  });

  it('steps over an entry left by a modal that is no longer open', async () => {
    window.history.pushState({ ednaliteModalDepth: 1 }, '');
    window.history.pushState(null, '');
    // Entries now: page, stale modal entry, newer page. Back lands on the stale entry.
    await fake.userBack();
    expect(fake.index()).toBe(0);
  });
});

describe('closeModalEntry', () => {
  it('removes the modal entry without calling onBack', async () => {
    const onBack = vi.fn();
    const handle = openModalEntry(onBack);

    closeModalEntry(handle);
    await fake.settle();

    expect(fake.index()).toBe(0);
    expect(onBack).not.toHaveBeenCalled();
  });

  it('does not step back when a navigation already left the modal entry', async () => {
    const handle = openModalEntry(vi.fn());
    window.history.pushState(null, '');

    closeModalEntry(handle);
    await fake.settle();

    expect(window.history.go).not.toHaveBeenCalled();
    expect(window.history.back).not.toHaveBeenCalled();
  });

  it('a modal opened right after another closes stays open', async () => {
    const first = openModalEntry(vi.fn());
    closeModalEntry(first);
    const secondOnBack = vi.fn();
    openModalEntry(secondOnBack);
    await fake.settle();

    expect(secondOnBack).not.toHaveBeenCalled();
    expect(fake.index()).toBe(1);
    expect(fake.entries).toHaveLength(2);
  });
});

describe('goToRoute', () => {
  it('sets the hash at once when no modal is open', () => {
    goToRoute('#/settings');
    expect(window.location.hash).toBe('#/settings');
  });

  it('removes the modal entry first, so Back from the new route returns to the page', async () => {
    const onBack = vi.fn();
    openModalEntry(onBack);

    goToRoute('#/settings');
    await fake.settle();

    expect(window.history.go).toHaveBeenCalledWith(-1);
    expect(fake.index()).toBe(0);
    expect(window.location.hash).toBe('#/settings');
  });

  it('a close followed by a navigation steps back only once', async () => {
    const handle = openModalEntry(vi.fn());
    closeModalEntry(handle);
    goToRoute('#/settings');
    await fake.settle();

    const steps = window.history.go.mock.calls.length + window.history.back.mock.calls.length;
    expect(steps).toBe(1);
    expect(fake.index()).toBe(0);
    expect(window.location.hash).toBe('#/settings');
  });
});

describe('dropStaleModalEntries', () => {
  it('steps back over modal entries left by a reload', async () => {
    window.history.pushState({ ednaliteModalDepth: 1 }, '');
    dropStaleModalEntries();
    await fake.settle();
    expect(fake.index()).toBe(0);
  });

  it('does nothing on a plain entry', async () => {
    dropStaleModalEntries();
    await fake.settle();
    expect(window.history.go).not.toHaveBeenCalled();
  });
});
