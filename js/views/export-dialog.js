// js/views/export-dialog.js
// Export dialog: hands a project's samples over as a CSV or SQLite file.
import { getProject, getSamplesByProject } from '../db.js';
import { projectSchema } from '../field-model.js';
import { showToast } from '../ui.js';
import { generateCSV, generateSQLite, shareOrDownload } from '../export.js';
import { sanitizeFilename } from '../util.js';
import { trapModal } from './more-modal.js';

/**
 * Formats today's date in the device's time zone as YYYY-MM-DD, for export filenames.
 *
 * @returns {string} Local calendar date, e.g. "2026-03-17".
 * @remarks Local, not UTC: an export made in the evening in the Americas is
 * named for the day the collector sees on the device.
 */
function todayString() {
  const now = new Date();
  /**
   * Pads a date part to two digits.
   *
   * @param {number} n - Month or day.
   * @returns {string} Two-digit string.
   */
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * True from the first tap on Export Data until its dialog is in the page, so
 * a second tap in between does not open a second dialog.
 *
 * @type {boolean}
 */
let opening = false;

/**
 * Builds a dialog button.
 *
 * @param {string} text - Button label.
 * @param {string} className - CSS class.
 * @returns {HTMLButtonElement} The button.
 */
function dialogButton(text, className) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className;
  btn.textContent = text;
  return btn;
}

/**
 * Shows a modal dialog that exports a project's samples as a CSV or SQLite file.
 *
 * The dialog shows the sample count, the two export buttons, and Cancel. A
 * file goes to the share sheet when the browser can share files, otherwise it
 * is downloaded. The dialog closes after an export, whether it worked or not;
 * a failed export is reported with a toast.
 *
 * @param {string} projectId - UUID of the project to export.
 * @returns {Promise<void>} Resolves when the dialog is showing, or when it is
 *   not shown (project not found, or a dialog is already open).
 * @remarks Dismissed by Cancel, Escape, a tap on the backdrop, or a route
 * change. The buttons are disabled while an export runs: a second share
 * request during an open share sheet is rejected by the browser.
 * @example
 * document.getElementById('export-btn').onclick = () => showExportDialog('proj-abc-123');
 */
export async function showExportDialog(projectId) {
  if (opening || document.querySelector('.modal-overlay')) return;
  opening = true;
  let project;
  let samples;
  try {
    project = await getProject(projectId);
    samples = project ? await getSamplesByProject(projectId) : [];
  } finally {
    opening = false;
  }
  if (!project) {
    showToast('Project not found', 'error');
    return;
  }

  const filename = `${sanitizeFilename(projectSchema(project).title)}_${todayString()}`;

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';

  const dialog = document.createElement('div');
  dialog.className = 'modal-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'export-dialog-title');

  const heading = document.createElement('h2');
  heading.id = 'export-dialog-title';
  heading.textContent = 'Export Samples';

  const countEl = document.createElement('p');
  countEl.className = 'export-count';
  countEl.textContent = `${samples.length} sample${samples.length !== 1 ? 's' : ''} in this project`;

  const csvBtn = dialogButton('Export CSV', 'btn-primary');
  const sqliteBtn = dialogButton('Export SQLite', 'btn-primary');
  const cancelBtn = dialogButton('Cancel', 'btn-secondary');
  const exportButtons = [csvBtn, sqliteBtn];

  const btnRow = document.createElement('div');
  btnRow.className = 'modal-btn-row';
  btnRow.append(csvBtn, sqliteBtn, cancelBtn);

  dialog.append(heading, countEl, btnRow);
  overlay.appendChild(dialog);
  document.body.appendChild(overlay);

  /**
   * Removes the dialog and releases the modal trap.
   *
   * @returns {void}
   */
  function closeDialog() {
    overlay.remove();
    release();
  }

  const release = trapModal(overlay, dialog, closeDialog);

  /**
   * Builds one export file, hands it over, and closes the dialog.
   *
   * @param {string} formatName - Format named in the error toast ('CSV' or 'SQLite').
   * @param {string} extension - File extension without the dot.
   * @param {string} mimeType - MIME type of the file.
   * @param {() => string|Uint8Array|Promise<string|Uint8Array>} build - Produces the file content.
   * @returns {Promise<void>}
   */
  async function runExport(formatName, extension, mimeType, build) {
    exportButtons.forEach((btn) => { btn.disabled = true; });
    try {
      await shareOrDownload(await build(), `${filename}.${extension}`, mimeType);
    } catch (err) {
      showToast(`${formatName} export failed. Check the free storage on this device, then try again.`, 'error');
      console.error(`${formatName} export error:`, err);
    }
    closeDialog();
  }

  cancelBtn.addEventListener('click', closeDialog);
  csvBtn.addEventListener('click', () =>
    runExport('CSV', 'csv', 'text/csv', () => generateCSV(project, samples)));
  sqliteBtn.addEventListener('click', () =>
    runExport('SQLite', 'db', 'application/x-sqlite3', () => generateSQLite(project, samples)));
}
