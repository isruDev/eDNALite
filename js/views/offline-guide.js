// js/views/offline-guide.js
// Offline Access views: per-browser install and clear-data steps, per platform.
import { showView, clearElement } from '../ui.js';
import { navigate } from '../app.js';
import { detectBrowser } from '../browser-detect.js';
import { orderGuides } from '../browser-guides.js';

/** @typedef {import('../browser-guides.js').BrowserGuide} BrowserGuide */

/**
 * Shown before every browser's clear-data steps: clearing can delete the
 * app's IndexedDB, which holds every project and sample.
 *
 * @type {string}
 */
const CLEAR_DATA_WARNING = 'Back up or export your data first (More > "Back up all data"). Clearing website data can delete every project and sample stored in this app on this device.';

/**
 * iOS keeps a Home Screen web app's storage apart from the browser tab's.
 *
 * @type {string}
 */
const IOS_STORAGE_NOTE = 'On iPhone and iPad, the Home Screen app keeps its own data, separate from the browser tab. Use the same one every time, and back up before you switch.';

/**
 * Determines whether the service worker is active and controlling the page.
 *
 * @returns {boolean} True if navigator.serviceWorker.controller is set.
 */
function isOfflineReady() {
  return Boolean(navigator.serviceWorker && navigator.serviceWorker.controller);
}

/**
 * Creates an element with a class name and optional text.
 *
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag - Tag name.
 * @param {string} className - Class attribute value.
 * @param {string} [text] - Text content.
 * @returns {HTMLElementTagNameMap[K]} The new element.
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Builds the offline status pill.
 *
 * @returns {HTMLElement} A div with class `offline-status` and either `ready` or `not-ready`.
 */
function buildStatusPill() {
  const ready = isOfflineReady();
  return el('div', `offline-status ${ready ? 'ready' : 'not-ready'}`, ready ? 'Ready for offline use' : 'Not ready for offline use');
}

/**
 * Builds a numbered list of steps.
 *
 * @param {string[]} steps - Instruction text, one entry per step.
 * @param {string} [extraClass] - Extra class for the list, e.g. `clear-steps`.
 * @returns {HTMLOListElement} An ordered list; each item has class `install-step`.
 * @remarks The visible number is drawn by the stylesheet and hidden from
 * screen readers, which announce the list position themselves.
 */
function buildSteps(steps, extraClass) {
  const list = el('ol', extraClass ? `install-steps ${extraClass}` : 'install-steps');
  steps.forEach((text, index) => {
    const number = el('span', 'install-step-number', String(index + 1));
    number.setAttribute('aria-hidden', 'true');
    const step = el('li', 'install-step');
    step.append(number, el('p', 'install-step-text', text));
    list.appendChild(step);
  });
  return list;
}

/**
 * Builds the tappable summary row of one browser: name and tags.
 *
 * @param {BrowserGuide} guide - The browser's guide.
 * @param {boolean} yours - True when this is the browser the page runs in.
 * @returns {HTMLElement} The summary element.
 */
function buildSummary(guide, yours) {
  const summary = el('summary', 'browser-guide-summary');
  summary.appendChild(el('span', 'browser-guide-name', guide.name));
  if (yours) summary.appendChild(el('span', 'browser-tag browser-tag-yours', 'Your browser'));
  if (guide.best) summary.appendChild(el('span', 'browser-tag browser-tag-best', guide.best));
  return summary;
}

/**
 * Builds one browser's collapsible section: install steps and notes, then
 * the data warning, what clearing deletes, and the clear steps.
 *
 * @param {BrowserGuide} guide - The browser's guide.
 * @param {{ open: boolean, yours: boolean, site: string }} options - `open`
 *   expands the section; `yours` tags it as the current browser; `site`
 *   replaces `{site}` in the clear steps.
 * @returns {HTMLDetailsElement} The section.
 */
function buildBrowserSection(guide, { open, yours, site }) {
  const details = el('details', 'browser-guide');
  details.dataset.browser = guide.id;
  details.open = open;

  const body = el('div', 'browser-guide-body');
  body.appendChild(el('h4', 'browser-guide-subheading', 'Install to Home Screen'));
  if (guide.installLead) body.appendChild(el('p', 'install-lead', guide.installLead));
  body.appendChild(buildSteps(guide.install));
  for (const note of guide.installNotes) body.appendChild(el('p', 'install-note', note));

  body.append(
    el('h4', 'browser-guide-subheading', "Clear this site's data"),
    el('p', 'troubleshoot-warning', CLEAR_DATA_WARNING),
    el('p', 'clear-effect', guide.clearEffect),
    buildSteps(guide.clear.map((step) => step.replaceAll('{site}', site)), 'clear-steps'),
  );

  details.append(buildSummary(guide, yours), body);
  return details;
}

/**
 * Renders the Offline Access guide for one platform: offline status, then
 * every browser's install and clear-data steps. The detected browser comes
 * first and open; the others follow, collapsed.
 *
 * @param {'ios'|'android'} platform - The platform to render instructions for.
 * @param {{ platform: string, browser: string }} [detected] - Which browser the
 *   page runs in. Defaults to detectBrowser().
 * @returns {Promise<void>}
 * @example
 * await renderOfflineGuide('ios');
 */
export async function renderOfflineGuide(platform, detected = detectBrowser()) {
  const viewName = `offline-${platform}`;
  showView(viewName);

  const container = document.getElementById(`offline-${platform}-content`);
  if (!container) return;
  clearElement(container);

  const wrapper = el('div', 'offline-guide');
  wrapper.append(
    el('h2', 'offline-guide-title', platform === 'ios' ? 'Offline Access (iOS)' : 'Offline Access (Android)'),
    buildStatusPill(),
  );
  if (platform === 'ios') wrapper.appendChild(el('p', 'storage-note', IOS_STORAGE_NOTE));

  const { guides, matched } = orderGuides(platform, detected);
  const site = location.hostname;
  guides.forEach((guide, index) => {
    if (index === 1) wrapper.appendChild(el('h3', 'other-browsers-heading', 'Other browsers'));
    wrapper.appendChild(buildBrowserSection(guide, { open: index === 0, yours: matched && index === 0, site }));
  });
  container.appendChild(wrapper);

  const backBtn = document.querySelector(`[data-view="${viewName}"] .btn-back`);
  if (backBtn) backBtn.onclick = () => navigate('#/');
}
