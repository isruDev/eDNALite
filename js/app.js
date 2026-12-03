// Application entry point: start-up sequence and the hash router.
import { initDB, requestPersistentStorage } from './db.js';
import { showToast } from './ui.js';
import { startGpsWatch } from './gps.js';
import { initGpsPill } from './gps-pill.js';
import { openMoreModal } from './views/more-modal.js';
import { applyTheme, applyScale } from './views/settings.js';
import { goToRoute, dropStaleModalEntries } from './modal-history.js';
import { trackVisualViewport } from './visual-viewport.js';
import { watchForUpdates } from './sw-update.js';
import { trackTypedInput } from './unsaved-input.js';
import { allowRouteChange } from './views/unsaved-guard.js';
import { installPipeGuard } from './pipe-guard.js';
import { refreshBackupBanner, watchAppInstall } from './views/backup-banner.js';

/**
 * @typedef {{ route: string, params: Record<string, string> }} ParsedRoute
 */

/**
 * One screen of the app.
 *
 * @typedef {Object} Route
 * @property {string} name - Route name returned by parseRoute().
 * @property {RegExp} pattern - Matches the hash path (the hash without its leading #).
 *   A named group becomes a route parameter.
 * @property {() => Promise<Record<string, Function>>} load - Imports the view module.
 * @property {(view: Record<string, Function>, params: Record<string, string>) => unknown} render -
 *   Calls the view module's render function.
 */

/**
 * The route table. The first entry (home) also renders for unknown hashes.
 *
 * @type {ReadonlyArray<Route>}
 */
const ROUTES = [
  {
    name: 'home',
    pattern: /^\/?$/,
    load: () => import('./views/home.js'),
    render: (view) => view.renderHome(),
  },
  {
    name: 'project-new',
    pattern: /^\/project\/new$/,
    load: () => import('./views/project-form.js'),
    render: (view) => view.renderProjectForm(),
  },
  {
    name: 'project-edit',
    pattern: /^\/project\/(?<id>[^/]+)\/edit$/,
    load: () => import('./views/project-form.js'),
    render: (view, params) => view.renderProjectForm(params.id),
  },
  {
    name: 'project-scan',
    pattern: /^\/project\/(?<id>[^/]+)\/scan$/,
    load: () => import('./views/sample-entry.js'),
    render: (view, params) => view.renderSampleEntry(params.id),
  },
  {
    name: 'project-dashboard',
    pattern: /^\/project\/(?<id>[^/]+)$/,
    load: () => import('./views/project-dashboard.js'),
    render: (view, params) => view.renderProjectDashboard(params.id),
  },
  {
    name: 'sample-edit',
    pattern: /^\/sample\/(?<id>[^/]+)\/edit$/,
    load: () => import('./views/sample-detail.js'),
    render: (view, params) => view.renderSampleEdit(params.id),
  },
  {
    name: 'sample-detail',
    pattern: /^\/sample\/(?<id>[^/]+)$/,
    load: () => import('./views/sample-detail.js'),
    render: (view, params) => view.renderSampleDetail(params.id),
  },
  {
    name: 'offline-ios',
    pattern: /^\/offline\/ios$/,
    load: () => import('./views/offline-guide.js'),
    render: (view) => view.renderOfflineGuide('ios'),
  },
  {
    name: 'offline-android',
    pattern: /^\/offline\/android$/,
    load: () => import('./views/offline-guide.js'),
    render: (view) => view.renderOfflineGuide('android'),
  },
  {
    name: 'about',
    pattern: /^\/about$/,
    load: () => import('./views/about.js'),
    render: (view) => view.renderAbout(),
  },
  {
    name: 'settings',
    pattern: /^\/settings$/,
    load: () => import('./views/settings.js'),
    render: (view) => view.renderSettings(),
  },
  {
    name: 'changelog',
    pattern: /^\/changelog$/,
    load: () => import('./views/changelog.js'),
    render: (view) => view.renderChangelog(),
  },
];

/**
 * Finds the route table entry for a URL hash.
 *
 * @param {string} hash - The full hash string, with or without its leading #.
 * @returns {{ entry: Route, params: Record<string, string> }|null} The matching
 *   entry and its parameters, or null when no route matches.
 */
function matchRoute(hash) {
  const path = hash.replace(/^#/, '');
  for (const entry of ROUTES) {
    const match = entry.pattern.exec(path);
    if (match) return { entry, params: { ...match.groups } };
  }
  return null;
}

/**
 * Parses a URL hash into a route name and its parameters.
 *
 * @param {string} hash - The full hash string (e.g., '#/project/abc-123/edit').
 * @returns {ParsedRoute} The matched route name and parameters, or
 *   { route: '404', params: {} } when no route matches.
 * @example
 * parseRoute('#/project/abc-123'); // { route: 'project-dashboard', params: { id: 'abc-123' } }
 * parseRoute('#/'); // { route: 'home', params: {} }
 */
export function parseRoute(hash) {
  const matched = matchRoute(hash);
  return matched
    ? { route: matched.entry.name, params: matched.params }
    : { route: '404', params: {} };
}

/**
 * Navigates to a hash-based route.
 *
 * @param {string} hash - The target hash (e.g., '#/project/abc-123').
 * @returns {void}
 * @remarks History entries of open modals are removed first, so Back from the
 * new route returns to the page and not to a closed modal.
 * @example
 * navigate('#/project/abc-123');
 */
export function navigate(hash) {
  goToRoute(hash);
}

/**
 * Renders the view for the current location hash. An unknown hash renders the
 * home view.
 *
 * @returns {Promise<void>} Resolves when the view has rendered or failed.
 * @remarks Never rejects: a view that fails to load or render is logged and
 * reported to the user as a toast. A half-filled form is not left silently:
 * allowRouteChange asks first, and Keep editing reopens the form instead.
 * After a view renders, the backup banner (js/views/backup-banner.js) is
 * drawn for it.
 * @example
 * window.addEventListener('hashchange', onRouteChange);
 */
export async function onRouteChange() {
  if (!(await allowRouteChange())) return;
  const { entry, params } = matchRoute(window.location.hash) ?? { entry: ROUTES[0], params: {} };
  try {
    await entry.render(await entry.load(), params);
    // Not awaited: the banner reads storage estimates and must not delay the screen.
    refreshBackupBanner();
  } catch (err) {
    console.error(`[router] Could not render route "${entry.name}":`, err);
    showToast('Could not open this screen. Reload the app and try again.', 'error');
  }
}

/**
 * Registers the service worker that makes the app work offline, and watches
 * it for new app versions (see js/sw-update.js).
 *
 * @returns {Promise<void>} Resolves when registration succeeds or fails.
 * @remarks Never rejects: without a service worker (unsupported browser or an
 * insecure origin) the app still works while online.
 */
async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.register('./sw.js');
    watchForUpdates(registration);
  } catch (err) {
    console.warn('Service worker registration failed:', err);
  }
}

/**
 * Opens the database and asks the browser not to evict it.
 *
 * @returns {Promise<void>} Resolves when the database is open or has failed to open.
 * @remarks Never rejects: when the browser blocks storage the user is told
 * that samples cannot be saved. Once the browser answers the persistence
 * request, the backup banner is drawn again: a refusal is a reason to show it.
 */
async function openStorage() {
  try {
    await initDB();
  } catch (err) {
    console.error('Could not open the database:', err);
    showToast(
      'This browser is blocking storage, so samples cannot be saved. Leave private browsing, then reload.',
      'error',
    );
    return;
  }
  // Not awaited: Firefox asks the user, and the app must not wait for the answer.
  requestPersistentStorage().then(() => refreshBackupBanner());
}

/**
 * Makes the whole header a "go home" tap target and wires the More button.
 *
 * @returns {void}
 * @remarks The title text covers about half of the header height on a phone,
 * so the header itself takes the tap. Taps on header buttons keep their own action.
 */
function wireHeader() {
  const header = document.getElementById('app-header');
  if (header) {
    header.style.cursor = 'pointer';
    header.addEventListener('click', (event) => {
      if (event.target.closest('button')) return;
      navigate('#/');
    });
  }
  document.getElementById('more-btn')?.addEventListener('click', openMoreModal);
}

/**
 * Starts the app: typed-input tracking, the reserved pipe guard, service
 * worker and update watch, storage and the app-install watch (a new
 * persistence request), saved display settings, the header's
 * keyboard tracking (iOS), GPS, the header, and the router. Called once when
 * the page loads.
 *
 * @returns {Promise<void>} Resolves when the first view has rendered.
 * @remarks Typed-input tracking starts first, so an update found at startup
 * never reloads over a form the user has started typing into. The pipe guard
 * (js/pipe-guard.js) starts before any view renders a field.
 * @example
 * await init();
 */
export async function init() {
  trackTypedInput();
  installPipeGuard();
  await registerServiceWorker();
  await openStorage();
  watchAppInstall();
  applyTheme();
  applyScale();
  trackVisualViewport();
  startGpsWatch();
  initGpsPill();
  wireHeader();
  dropStaleModalEntries();

  window.addEventListener('hashchange', onRouteChange);
  await onRouteChange();
}

// Start automatically in the browser. Vitest sets import.meta.env.MODE to
// 'test'; in the browser import.meta.env is undefined.
if (typeof import.meta.env === 'undefined' || import.meta.env.MODE !== 'test') {
  init();
}
