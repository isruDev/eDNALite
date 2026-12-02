// js/views/about.js
// About view: app name, version, description, and the repository link.
import { showView, clearElement } from '../ui.js';
import { navigate } from '../app.js';

/**
 * Application version shown to the user. Set by hand at each release: with no
 * build step, package.json is not readable at runtime.
 *
 * @type {string}
 */
const APP_VERSION = '1.5.0';

/**
 * Renders the About view: app name, version, description, and a link to the
 * GitHub repository (opens outside the app).
 *
 * @returns {Promise<void>}
 * @example
 * await renderAbout();
 */
export async function renderAbout() {
  showView('about');

  const container = document.getElementById('about-content');
  if (!container) return;
  clearElement(container);

  const wrapper = document.createElement('div');
  wrapper.className = 'about-info';

  const appName = document.createElement('h2');
  appName.className = 'about-app-name';
  appName.textContent = 'eDNALite';

  const version = document.createElement('p');
  version.className = 'about-version';
  version.textContent = `Version ${APP_VERSION}`;

  const description = document.createElement('p');
  description.className = 'about-description';
  description.textContent = 'Offline-first app for logging environmental DNA sample metadata in the field.';

  const linkRow = document.createElement('p');
  linkRow.className = 'about-link-row';

  const link = document.createElement('a');
  link.href = 'https://github.com/isruDev/eDNABook';
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = 'View on GitHub';

  linkRow.appendChild(link);

  wrapper.appendChild(appName);
  wrapper.appendChild(version);
  wrapper.appendChild(description);
  wrapper.appendChild(linkRow);
  container.appendChild(wrapper);

  const backBtn = document.querySelector('[data-view="about"] .btn-back');
  if (backBtn) {
    backBtn.onclick = () => navigate('#/');
  }
}
