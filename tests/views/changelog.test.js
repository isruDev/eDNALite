// tests/views/changelog.test.js
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../../js/app.js', () => ({
  navigate: vi.fn(),
}));

import { navigate } from '../../js/app.js';
import { renderChangelog } from '../../js/views/changelog.js';

const CACHE_KEY = 'edna-changelog-cache';

const API_COMMITS = [
  { sha: 'abcdef1234567890', commit: { message: 'fix: keep GPS on retake\n\nBody text', author: { date: '2026-03-28T12:00:00Z' } } },
  { sha: '1234567abcdef890', commit: { message: 'docs: field guide', author: { date: '2026-03-27T12:00:00Z' } } },
];

/**
 * Builds a fetch response that resolves with JSON.
 *
 * @param {unknown} body - Parsed response body.
 * @param {number} [status=200] - HTTP status.
 * @returns {{ ok: boolean, status: number, json: () => Promise<unknown> }} Minimal Response.
 */
function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = `
    <div class="view" data-view="changelog">
      <button class="btn-back">Back</button>
      <div id="changelog-content"></div>
    </div>
  `;
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('renderChangelog', () => {
  it('asks the GitHub API for the newest 50 commits of isruDev/eDNALite', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(API_COMMITS)));

    await renderChangelog();

    expect(fetch.mock.calls[0][0])
      .toBe('https://api.github.com/repos/isruDev/eDNALite/commits?per_page=50');
  });

  it('lists each commit with its short hash and the first line of its message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(API_COMMITS)));

    await renderChangelog();

    const entries = [...document.querySelectorAll('.changelog-entry')];
    expect(entries.map((e) => e.querySelector('.changelog-sha').textContent)).toEqual(['abcdef1', '1234567']);
    expect(entries.map((e) => e.querySelector('.changelog-message').textContent))
      .toEqual(['fix: keep GPS on retake', 'docs: field guide']);
    expect(document.querySelector('.changelog-loading')).toBeNull();
  });

  it('keeps the fetched list for later offline use', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(API_COMMITS)));
    await renderChangelog();
    expect(JSON.parse(localStorage.getItem(CACHE_KEY))).toHaveLength(2);
  });

  it('shows the kept list when offline', async () => {
    localStorage.setItem(CACHE_KEY, JSON.stringify([{ date: '2026-03-28T12:00:00Z', message: 'kept entry', sha: 'aaaaaaa' }]));
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await renderChangelog();

    expect(document.querySelector('.changelog-message').textContent).toBe('kept entry');
  });

  it('shows the kept list when GitHub refuses the request (rate limit)', async () => {
    localStorage.setItem(CACHE_KEY, JSON.stringify([{ date: '2026-03-28T12:00:00Z', message: 'kept entry', sha: 'aaaaaaa' }]));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ message: 'rate limit' }, 403)));

    await renderChangelog();

    expect(document.querySelector('.changelog-message').textContent).toBe('kept entry');
  });

  it('says how to load the list when offline with nothing kept', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await renderChangelog();

    expect(document.querySelector('.changelog-empty').textContent).toContain('Connect to the internet');
    expect(document.querySelectorAll('.changelog-entry')).toHaveLength(0);
  });

  it.each([
    ['text that is not JSON', 'not json'],
    ['JSON that is not a list', '{"message":"x"}'],
    ['a list of the wrong things', '[1, null, {"sha": 5}]'],
  ])('ignores a kept value that is %s', async (_name, stored) => {
    localStorage.setItem(CACHE_KEY, stored);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await renderChangelog();

    expect(document.querySelector('.changelog-empty')).not.toBeNull();
    expect(document.querySelectorAll('.changelog-entry')).toHaveLength(0);
  });

  it('ignores a response that is not a list of commits', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ unexpected: true })));

    await renderChangelog();

    expect(document.querySelector('.changelog-empty')).not.toBeNull();
  });

  it('gives up on a request that does not answer and shows the kept list', async () => {
    vi.useFakeTimers();
    localStorage.setItem(CACHE_KEY, JSON.stringify([{ date: '2026-03-28T12:00:00Z', message: 'kept entry', sha: 'aaaaaaa' }]));
    vi.stubGlobal('fetch', vi.fn((_url, options) => new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    })));

    const rendering = renderChangelog();
    await vi.advanceTimersByTimeAsync(7999);
    expect(document.querySelector('.changelog-loading')).not.toBeNull();
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await rendering;

    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    expect(document.querySelector('.changelog-message').textContent).toBe('kept entry');
  });

  it('Back returns to Settings', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(API_COMMITS)));
    await renderChangelog();
    document.querySelector('[data-view="changelog"] .btn-back').click();
    expect(navigate).toHaveBeenCalledWith('#/settings');
  });

  it('Back works while the list is still loading', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    renderChangelog();
    await Promise.resolve();

    document.querySelector('[data-view="changelog"] .btn-back').click();

    expect(navigate).toHaveBeenCalledWith('#/settings');
  });
});
