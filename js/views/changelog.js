// js/views/changelog.js
// Changelog view: the repository's recent commits, kept for offline reading.
import { showView, clearElement } from '../ui.js';
import { navigate } from '../app.js';

/**
 * GitHub API URL for the newest 50 commits. Needs no sign-in for a public
 * repository; GitHub allows 60 requests an hour per network address.
 *
 * @type {string}
 */
const COMMITS_URL = 'https://api.github.com/repos/isruDev/eDNABook/commits?per_page=50';

/**
 * localStorage key for the commit list of the last successful request.
 *
 * @type {string}
 */
const CACHE_KEY = 'edna-changelog-cache';

/**
 * How long to wait for GitHub before showing the kept list. A weak field
 * signal otherwise leaves the view on "Loading" for minutes.
 *
 * @type {number}
 */
const REQUEST_TIMEOUT_MS = 8000;

/**
 * One changelog line.
 *
 * @typedef {{ date: string, message: string, sha: string }} ChangelogEntry
 */

/**
 * Checks that a value read from storage is a list of changelog entries.
 *
 * @param {unknown} value - Parsed JSON.
 * @returns {value is ChangelogEntry[]} True when every item has string date, message, and sha.
 */
function isEntryList(value) {
  return Array.isArray(value) && value.every((entry) =>
    entry !== null && typeof entry === 'object'
    && typeof entry.date === 'string' && typeof entry.message === 'string' && typeof entry.sha === 'string');
}

/**
 * Reads the commit list kept from the last successful request.
 *
 * @returns {ChangelogEntry[]} The kept list, or an empty list when nothing
 *   valid is stored or storage is unavailable.
 */
function readKeptCommits() {
  try {
    const kept = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
    return isEntryList(kept) ? kept : [];
  } catch {
    return [];
  }
}

/**
 * Fetches the commit list from GitHub and keeps it for offline use. Falls
 * back to the kept list when the request fails, is refused (rate limit),
 * returns something unexpected, or takes longer than REQUEST_TIMEOUT_MS.
 *
 * @returns {Promise<ChangelogEntry[]>} Newest commits first: ISO date, first
 *   line of the message, 7-character hash. Empty when the request fails and
 *   nothing is kept.
 */
async function fetchCommits() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(COMMITS_URL, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const commits = data.map((c) => ({
      date: c.commit.author.date,
      message: c.commit.message.split('\n')[0],
      sha: c.sha.slice(0, 7),
    }));
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(commits));
    } catch {
      // Storage full or unavailable: the list is shown but not kept.
    }
    return commits;
  } catch {
    return readKeptCommits();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Formats an ISO date string to a short readable format.
 *
 * @param {string} isoDate - ISO 8601 date string.
 * @returns {string} Formatted date like "Mar 28, 2026".
 */
function formatCommitDate(isoDate) {
  return new Date(isoDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * Builds the row for one commit: hash and date above the message.
 *
 * @param {ChangelogEntry} commit - The commit to show.
 * @returns {HTMLElement} The row element.
 */
function buildEntry(commit) {
  const sha = document.createElement('span');
  sha.className = 'changelog-sha';
  sha.textContent = commit.sha;

  const date = document.createElement('span');
  date.className = 'changelog-date';
  date.textContent = formatCommitDate(commit.date);

  const meta = document.createElement('div');
  meta.className = 'changelog-meta';
  meta.append(sha, date);

  const message = document.createElement('p');
  message.className = 'changelog-message';
  message.textContent = commit.message;

  const entry = document.createElement('div');
  entry.className = 'changelog-entry';
  entry.append(meta, message);
  return entry;
}

/**
 * Renders the Changelog view with the commit history from GitHub, or the
 * list kept from the last visit when GitHub cannot be reached.
 *
 * @returns {Promise<void>} Resolves when the list, or the message that there
 *   is none, is showing.
 * @example
 * await renderChangelog();
 */
export async function renderChangelog() {
  showView('changelog');

  // Before the request: Back must work while the list is loading.
  const backBtn = document.querySelector('[data-view="changelog"] .btn-back');
  if (backBtn) backBtn.onclick = () => navigate('#/settings');

  const container = document.getElementById('changelog-content');
  if (!container) return;
  clearElement(container);

  const title = document.createElement('h2');
  title.className = 'changelog-title';
  title.textContent = 'Changelog';

  const loading = document.createElement('p');
  loading.className = 'changelog-loading';
  loading.setAttribute('role', 'status');
  loading.textContent = 'Loading commits...';

  const wrapper = document.createElement('div');
  wrapper.className = 'changelog-page';
  wrapper.append(title, loading);
  container.appendChild(wrapper);

  const commits = await fetchCommits();
  loading.remove();

  if (commits.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'changelog-empty';
    empty.textContent = 'No changelog data available. Connect to the internet to load.';
    wrapper.appendChild(empty);
    return;
  }

  const list = document.createElement('div');
  list.className = 'changelog-list';
  list.append(...commits.map(buildEntry));
  wrapper.appendChild(list);
}
