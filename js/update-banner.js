// The "Update ready" banner: shown when a new app version is installed but a
// form still holds unsaved input, so the app must not reload by itself.
import { createElement } from './ui.js';

/** Id of the banner element; at most one exists. */
export const UPDATE_BANNER_ID = 'update-banner';

/** Class on <body> while the banner shows, so page content can clear it. */
const BODY_CLASS = 'has-update-banner';

/**
 * Shows the "Update ready" banner with one large "Reload now" button.
 *
 * @param {() => void} onReload - Called when the button is tapped.
 * @param {Document} [doc=document] - Document to show the banner in.
 * @returns {void}
 * @remarks Does nothing when the banner already shows. The banner stays until
 * the page reloads; it has no close button, so the update cannot be lost by
 * a stray tap.
 * @example
 * showUpdateBanner(() => window.location.reload());
 */
export function showUpdateBanner(onReload, doc = document) {
  if (doc.getElementById(UPDATE_BANNER_ID)) return;

  const button = createElement('button', { type: 'button', className: 'btn-primary btn-large update-banner-btn' }, 'Reload now');
  button.addEventListener('click', onReload);

  const banner = createElement('div', { id: UPDATE_BANNER_ID, className: 'update-banner', role: 'status' }, [
    createElement('p', { className: 'update-banner-title' }, 'Update ready'),
    createElement('p', { className: 'update-banner-text' }, 'Save your work first: reloading clears anything not saved.'),
    button,
  ]);
  doc.body.appendChild(banner);
  doc.body.classList.add(BODY_CLASS);
}
