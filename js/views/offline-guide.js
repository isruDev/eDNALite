// js/views/offline-guide.js
// Offline Access views: install steps and cache troubleshooting, per platform.
import { showView, clearElement } from '../ui.js';
import { navigate } from '../app.js';

/**
 * Steps that install the app to the home screen, per platform.
 *
 * @type {Record<'ios'|'android', string[]>}
 */
const INSTALL_STEPS = {
  ios: [
    'Open this page in Safari.',
    'Tap the Share button (square with arrow) in the toolbar.',
    'Scroll down and tap "Add to Home Screen".',
    'Tap "Add" to confirm.',
  ],
  android: [
    'Open this page in Chrome.',
    'Tap the three-dot menu in the top-right corner.',
    'Tap "Add to Home screen" or "Install app".',
    'Tap "Install" or "Add" to confirm.',
  ],
};

/**
 * Shown above the cache-clearing steps: on iOS, and in most browsers' "site
 * data" options, clearing also deletes the app's IndexedDB, which holds every
 * project and sample.
 *
 * @type {string}
 */
const CLEAR_DATA_WARNING = 'Export your data first. Clearing website data can delete every project and sample stored in this app on this device.';

/**
 * How to clear the cached copy of the app, per platform and browser.
 *
 * @type {Record<'ios'|'android', Array<{ browser: string, steps: string }>>}
 */
const TROUBLESHOOT = {
  ios: [
    {
      browser: 'Safari',
      steps: 'Settings > Safari > Advanced > Website Data > find this site and swipe to delete. Or tap "Clear History and Website Data" to clear all sites.',
    },
  ],
  android: [
    {
      browser: 'Chrome',
      steps: 'Settings > Privacy and Security > Clear Browsing Data > select "Cached images and files".',
    },
    {
      browser: 'Firefox',
      steps: 'Tap the shield icon in the address bar to clear cache for this specific site.',
    },
  ],
};

/**
 * Determines whether the service worker is active and controlling the page.
 *
 * @returns {boolean} True if navigator.serviceWorker.controller is set.
 */
function isOfflineReady() {
  return Boolean(navigator.serviceWorker && navigator.serviceWorker.controller);
}

/**
 * Builds the offline status pill.
 *
 * @returns {HTMLElement} A div with class `offline-status` and either `ready` or `not-ready`.
 */
function buildStatusPill() {
  const ready = isOfflineReady();
  const pill = document.createElement('div');
  pill.className = `offline-status ${ready ? 'ready' : 'not-ready'}`;
  pill.textContent = ready ? 'Ready for offline use' : 'Not ready for offline use';
  return pill;
}

/**
 * Builds the numbered list of install steps.
 *
 * @param {string[]} steps - Instruction text, one entry per step.
 * @returns {HTMLOListElement} An ordered list; each item has class `install-step`.
 * @remarks The visible number is drawn by the stylesheet and hidden from
 * screen readers, which announce the list position themselves.
 */
function buildInstallSteps(steps) {
  const list = document.createElement('ol');
  list.className = 'install-steps';
  steps.forEach((text, index) => {
    const number = document.createElement('span');
    number.className = 'install-step-number';
    number.setAttribute('aria-hidden', 'true');
    number.textContent = String(index + 1);

    const label = document.createElement('p');
    label.className = 'install-step-text';
    label.textContent = text;

    const step = document.createElement('li');
    step.className = 'install-step';
    step.append(number, label);
    list.appendChild(step);
  });
  return list;
}

/**
 * Builds the troubleshooting section for the given platform: the data-loss
 * warning, then cache-clearing instructions per browser.
 *
 * @param {'ios'|'android'} platform - The target platform.
 * @returns {HTMLElement} The section element.
 */
function buildTroubleshootSection(platform) {
  const section = document.createElement('section');
  section.className = 'troubleshoot-section';

  const heading = document.createElement('h3');
  heading.className = 'troubleshoot-heading';
  heading.textContent = 'Troubleshooting: Clearing Cache';

  const warning = document.createElement('p');
  warning.className = 'troubleshoot-warning';
  warning.textContent = CLEAR_DATA_WARNING;

  section.append(heading, warning);

  for (const entry of TROUBLESHOOT[platform]) {
    const browserLabel = document.createElement('p');
    browserLabel.className = 'troubleshoot-browser';
    browserLabel.textContent = entry.browser;

    const stepsText = document.createElement('p');
    stepsText.className = 'troubleshoot-steps';
    stepsText.textContent = entry.steps;

    section.append(browserLabel, stepsText);
  }

  return section;
}

/**
 * Renders the Offline Access guide for one platform: offline status, install
 * steps, and cache troubleshooting.
 *
 * @param {'ios'|'android'} platform - The platform to render instructions for.
 * @returns {Promise<void>}
 * @example
 * await renderOfflineGuide('ios');
 */
export async function renderOfflineGuide(platform) {
  const viewName = `offline-${platform}`;
  showView(viewName);

  const container = document.getElementById(`offline-${platform}-content`);
  if (!container) return;
  clearElement(container);

  const pageTitle = document.createElement('h2');
  pageTitle.className = 'offline-guide-title';
  pageTitle.textContent = platform === 'ios' ? 'Offline Access (iOS)' : 'Offline Access (Android)';

  const stepsHeading = document.createElement('h3');
  stepsHeading.className = 'install-steps-heading';
  stepsHeading.textContent = 'Install to Home Screen';

  const wrapper = document.createElement('div');
  wrapper.className = 'offline-guide';
  wrapper.append(
    pageTitle,
    buildStatusPill(),
    stepsHeading,
    buildInstallSteps(INSTALL_STEPS[platform]),
    buildTroubleshootSection(platform),
  );
  container.appendChild(wrapper);

  const backBtn = document.querySelector(`[data-view="${viewName}"] .btn-back`);
  if (backBtn) backBtn.onclick = () => navigate('#/');
}
