// js/views/more-modal.js
// The More menu, and the modal behaviour it shares with the export dialog.
import { getAllProjects, createProject, createProjectFromSchema } from '../db.js';
import { projectSchema } from '../field-model.js';
import { TEMPLATES } from '../templates.js';
import { parseTemplateFile, TemplateFileError } from '../template-share.js';
import { pickFile, showToast } from '../ui.js';
import { openModalEntry, closeModalEntry, goToRoute } from '../modal-history.js';
import { backUpAllData, restoreBackup } from './backup-dialogs.js';

/** Selector for the controls the Tab key can reach inside a dialog. */
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])';

/**
 * Makes an overlay that is already in the page behave as a modal: focus moves
 * into the dialog and Tab stays inside it, Escape, a tap on the backdrop, the
 * device Back button, and a route change dismiss it, and the page behind does
 * not scroll.
 *
 * @param {HTMLElement} overlay - Full-screen backdrop that contains the dialog.
 * @param {HTMLElement} dialog - The dialog box (role="dialog").
 * @param {() => void} onDismiss - Closes the dialog. Must call the returned release function.
 * @returns {() => void} Release function: removes the listeners and the
 *   modal's history entry, unlocks page scrolling, and returns focus to the
 *   element that had it before.
 * @remarks The modal adds a history entry (js/modal-history.js), so the
 * Android back button and the iOS back swipe close only the modal and the page
 * behind it stays. Scrolling is locked by the `modal-open` class on body
 * (css/style.css).
 * @example
 * const release = trapModal(overlay, dialog, () => { overlay.remove(); release(); });
 */
export function trapModal(overlay, dialog, onDismiss) {
  const opener = document.activeElement;

  /**
   * Dismisses on Escape and wraps Tab at the first and last control.
   *
   * @param {KeyboardEvent} event - Key press anywhere in the document.
   * @returns {void}
   */
  const onKeydown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onDismiss();
      return;
    }
    if (event.key !== 'Tab') return;
    const controls = [...dialog.querySelectorAll(FOCUSABLE)];
    if (controls.length === 0) {
      event.preventDefault();
      return;
    }
    const first = controls[0];
    const last = controls[controls.length - 1];
    const active = document.activeElement;
    const outside = !controls.includes(active);
    if (event.shiftKey && (active === first || outside)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || outside)) {
      event.preventDefault();
      first.focus();
    }
  };

  /**
   * Dismisses when the tap lands on the backdrop itself, not inside the dialog.
   *
   * @param {MouseEvent} event - Click on the overlay or one of its descendants.
   * @returns {void}
   */
  const onOverlayClick = (event) => {
    if (event.target === overlay) onDismiss();
  };

  document.addEventListener('keydown', onKeydown);
  window.addEventListener('hashchange', onDismiss);
  overlay.addEventListener('click', onOverlayClick);
  document.body.classList.add('modal-open');
  dialog.tabIndex = -1;
  dialog.focus();
  const historyEntry = openModalEntry(onDismiss);

  return () => {
    document.removeEventListener('keydown', onKeydown);
    window.removeEventListener('hashchange', onDismiss);
    closeModalEntry(historyEntry);
    document.body.classList.remove('modal-open');
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
  };
}

/**
 * Navigates to a hash route after the menu's history entry is removed.
 *
 * @param {string} hash - The target hash, e.g. '#/about'.
 * @returns {void}
 * @remarks app.js imports this module, so importing navigate() from app.js
 * would be a circular import; both use goToRoute.
 */
function navigateTo(hash) {
  goToRoute(hash);
}

/**
 * Returns a project title that no existing project uses, appending a number
 * suffix on collision (case-insensitive).
 *
 * @param {string} base - Preferred title.
 * @returns {Promise<string>} `base`, or `base 2`, `base 3`, ... when taken.
 */
async function uniqueTitle(base) {
  const existing = await getAllProjects();
  const taken = new Set(existing.map((p) => projectSchema(p).title.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  let n = 2;
  while (taken.has(`${base} ${n}`.toLowerCase())) n++;
  return `${base} ${n}`;
}

/**
 * Creates the sample project from the first built-in template and opens it.
 *
 * @returns {Promise<void>}
 * @throws {Error} When the project cannot be stored.
 * @remarks Not guarded against double calls: the menu button that calls it is
 * disabled while the call runs.
 */
async function createSampleProject() {
  const template = TEMPLATES[0];
  const name = await uniqueTitle(template.name);
  const project = await createProject(template.content.replace(template.name, name));
  navigateTo(`#/project/${project.id}`);
}

/**
 * Lets the user pick a template file and creates a project from it, then
 * opens the new project.
 *
 * @returns {Promise<void>} Resolves when the project is created, the file is
 *   rejected (error toast), or the picker is cancelled.
 * @remarks pickFile runs first, inside the tap gesture, so the picker opens.
 * Field keys from the file are kept, so exports from every collector who
 * imported the same file have matching columns.
 */
async function importTemplate() {
  const file = await pickFile('.json,application/json');
  if (!file) return;
  try {
    const schema = parseTemplateFile(await file.text());
    const project = await createProjectFromSchema({ ...schema, title: await uniqueTitle(schema.title) });
    showToast('Template imported');
    navigateTo(`#/project/${project.id}`);
  } catch (err) {
    if (err instanceof TemplateFileError) {
      showToast(err.message, 'error');
      return;
    }
    showToast('Import failed. Try again, or ask for a new copy of the file.', 'error');
    console.error('Template import error:', err);
  }
}

/**
 * One row of the More menu.
 *
 * @typedef {Object} MenuItem
 * @property {string} label - Row text.
 * @property {string} [route] - Hash route to open.
 * @property {() => Promise<void>} [action] - Work to run.
 * @property {boolean} [closeFirst] - Close the menu before the action starts,
 *   for actions that open dialogs of their own.
 */

/**
 * Menu rows of the More modal: each has a hash route to open or an action to run.
 *
 * @type {MenuItem[]}
 */
const MENU_ITEMS = [
  { label: 'Create Sample Project',    action: createSampleProject },
  { label: 'Import Template',          action: importTemplate },
  { label: 'Back up all data',         action: backUpAllData, closeFirst: true },
  { label: 'Restore backup',           action: restoreBackup, closeFirst: true },
  { label: 'Settings',                 route: '#/settings' },
  { label: 'Offline Access (iOS)',     route: '#/offline/ios' },
  { label: 'Offline Access (Android)', route: '#/offline/android' },
  { label: 'About eDNALite',           route: '#/about' },
];

/**
 * Release function of the open More modal's trap, or null when it is closed.
 *
 * @type {(() => void)|null}
 */
let releaseModal = null;

/**
 * Closes the More modal: removes it from the page, unlocks scrolling, and
 * returns focus to the More button. Does nothing when no modal is open.
 *
 * @returns {void}
 * @example
 * closeMoreModal();
 */
export function closeMoreModal() {
  const existing = document.querySelector('.more-modal-backdrop');
  if (existing) existing.remove();
  if (releaseModal) {
    const release = releaseModal;
    releaseModal = null;
    release();
  }
}

/**
 * Builds one menu row.
 *
 * @param {MenuItem} item - Entry of MENU_ITEMS.
 * @returns {HTMLLIElement} List item holding the row's button.
 * @remarks The button is disabled while its work runs, so rapid taps run it
 * once. The modal stays open until an action settles, then always closes; a
 * failed action is reported with a toast. A closeFirst action starts after
 * the modal is closed, still inside the tap, so its own dialogs and file
 * picker never sit on top of the menu.
 */
function buildMenuItem(item) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'more-modal-item';
  btn.textContent = item.label;
  btn.addEventListener('click', async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      if (item.closeFirst) closeMoreModal();
      if (item.action) await item.action();
      else navigateTo(item.route);
    } catch (err) {
      showToast(`${item.label} failed. Check the free storage on this device, then try again.`, 'error');
      console.error(`${item.label} error:`, err);
    } finally {
      closeMoreModal();
    }
  });

  const li = document.createElement('li');
  li.appendChild(btn);
  return li;
}

/**
 * Opens the More modal: a dialog with a close button and one row per entry
 * of MENU_ITEMS. Replaces a More modal that is already open.
 *
 * @returns {void}
 * @remarks Dismissed by the close button, Escape, a tap on the backdrop, or a
 * route change. The modal is removed from the page on close.
 * @example
 * document.getElementById('more-btn').addEventListener('click', openMoreModal);
 */
export function openMoreModal() {
  closeMoreModal();

  const backdrop = document.createElement('div');
  backdrop.className = 'more-modal-backdrop';

  const modal = document.createElement('div');
  modal.className = 'more-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'more-modal-title');

  const title = document.createElement('h2');
  title.id = 'more-modal-title';
  title.textContent = 'More';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'more-modal-close';
  closeBtn.setAttribute('aria-label', 'Close');
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', closeMoreModal);

  const header = document.createElement('div');
  header.className = 'more-modal-header';
  header.append(title, closeBtn);

  const list = document.createElement('ul');
  list.className = 'more-modal-list';
  list.append(...MENU_ITEMS.map(buildMenuItem));

  modal.append(header, list);
  backdrop.appendChild(modal);
  document.body.appendChild(backdrop);

  releaseModal = trapModal(backdrop, modal, closeMoreModal);
}
