// js/views/export-dialog.js
// Export dialog: hands a project's samples over as a CSV or SQLite file.
import { getProject, getSamplesByProject } from '../db.js';
import { projectSchema } from '../field-model.js';
import { showToast } from '../ui.js';
import { generateCSV, generateSQLite, shareOrDownload } from '../export.js';
import { sanitizeFilename, pad2 } from '../util.js';
import { trapModal } from './more-modal.js';
import { reportHandover, IN_DOWNLOADS_MESSAGE } from './file-handover.js';

/** Shown when the phone refused to share the .db file and downloaded it instead. */
const SQLITE_REFUSED_MESSAGE = "This phone can't share .db files. The CSV has the same data and can be shared.";

/**
 * Formats the current local date and time for export filenames.
 *
 * @returns {string} "YYYY-MM-DD_HHMMSS" in the device time zone, e.g. "2026-03-17_143005".
 * @remarks Local, not UTC: an export made in the evening in the Americas is
 * named for the day the collector sees on the device. The time makes every
 * export name new, so a second export on the same day does not make Chrome
 * ask "Download file again?" while the app already says the file is saved.
 */
function exportStamp() {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`
    + `_${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;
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
 * a failed export is reported with a toast, a download with a toast that names
 * the file, and a refused share (downloaded instead) with a dialog that stays
 * until tapped. For a refused .db file that dialog offers the CSV.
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

  const baseName = sanitizeFilename(projectSchema(project).title);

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
   * Builds one export file and hands it over. A failure is reported with a toast.
   *
   * @param {string} formatName - Format named in the error toast ('CSV' or 'SQLite').
   * @param {string} extension - File extension without the dot.
   * @param {string} mimeType - MIME type of the file.
   * @param {() => string|Uint8Array|Promise<string|Uint8Array>} build - Produces the file content.
   * @returns {Promise<{ name: string, outcome: import('../file-share.js').SHARE_OUTCOME }|null>}
   *   The file name and what happened to the file, or null when the export failed.
   */
  async function handOver(formatName, extension, mimeType, build) {
    const name = `${baseName}_${exportStamp()}.${extension}`;
    try {
      return { name, outcome: await shareOrDownload(await build(), name, mimeType) };
    } catch (err) {
      showToast(`${formatName} export failed. Tap Export Data to try again.`, 'error');
      console.error(`${formatName} export error:`, err);
      return null;
    }
  }

  /**
   * Tells the user where an exported file went. A refused .db share offers
   * the CSV, which phones can share.
   *
   * @param {{ name: string, outcome: import('../file-share.js').SHARE_OUTCOME }} handed - Result of handOver.
   * @returns {Promise<void>} Resolves when any dialog it shows has closed.
   */
  async function reportExport({ name, outcome }) {
    const isSqlite = name.endsWith('.db');
    await reportHandover(outcome, name, isSqlite
      ? { refusedMessage: SQLITE_REFUSED_MESSAGE, action: { label: 'Share as CSV instead', run: shareCsvInstead } }
      : { refusedMessage: IN_DOWNLOADS_MESSAGE });
  }

  /**
   * Hands over the CSV export, then reports where it went.
   *
   * @returns {Promise<void>}
   * @remarks Called inside the tap on "Share as CSV instead", so the share
   * sheet still has the user activation it needs.
   */
  async function shareCsvInstead() {
    const handed = await handOver('CSV', 'csv', 'text/csv', () => generateCSV(project, samples));
    if (handed) await reportExport(handed);
  }

  /**
   * Builds one export file, hands it over, closes the dialog, and then tells
   * the user where the file went.
   *
   * @param {string} formatName - Format named in the error toast ('CSV' or 'SQLite').
   * @param {string} extension - File extension without the dot.
   * @param {string} mimeType - MIME type of the file.
   * @param {() => string|Uint8Array|Promise<string|Uint8Array>} build - Produces the file content.
   * @returns {Promise<void>}
   */
  async function runExport(formatName, extension, mimeType, build) {
    exportButtons.forEach((btn) => { btn.disabled = true; });
    const handed = await handOver(formatName, extension, mimeType, build);
    closeDialog();
    if (handed) await reportExport(handed);
  }

  cancelBtn.addEventListener('click', closeDialog);
  csvBtn.addEventListener('click', () =>
    runExport('CSV', 'csv', 'text/csv', () => generateCSV(project, samples)));
  sqliteBtn.addEventListener('click', () =>
    runExport('SQLite', 'db', 'application/x-sqlite3', () => generateSQLite(project, samples)));
}
