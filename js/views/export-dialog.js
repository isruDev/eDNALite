// js/views/export-dialog.js
// Export dialog: hands a project's samples over as a CSV or SQLite file.
import { getProject, getSamplesByProject } from '../db.js';
import { projectSchema } from '../field-model.js';
import { showToast } from '../ui.js';
import { generateCSV, generateSQLite, shareOrDownload } from '../export.js';
import { SHARE_OUTCOME } from '../file-share.js';
import { sanitizeFilename, pad2 } from '../util.js';
import { trapModal } from './more-modal.js';
import { showChoiceDialog } from './choice-dialog.js';
import { askIfDownloadSaved, nameWithoutExtension } from './file-handover.js';

/** Shown when the phone refused to share the .db file and downloaded it instead. */
const SQLITE_REFUSED_MESSAGE = "This phone can't share .db files. The CSV has the same data and can be shared.";

/** Shown when the share screen closed before the file was sent. */
const NOT_SENT_MESSAGE = 'The share screen closed before the file was sent. Tap Try again.';

/**
 * One export file format.
 *
 * @typedef {object} ExportFormat
 * @property {'CSV'|'SQLite'} label - Format name in buttons, questions, and toasts.
 * @property {string} extension - File extension without the dot.
 * @property {string} mimeType - MIME type of the file.
 * @property {() => string|Uint8Array|Promise<string|Uint8Array>} build - Produces the file content.
 */

/**
 * One export file that was handed over.
 *
 * @typedef {object} HandedExport
 * @property {ExportFormat} format - Format of the file.
 * @property {string} name - Name the file was handed over under.
 * @property {import('../file-share.js').SHARE_OUTCOME} outcome - What happened to the file.
 */

/**
 * Builds one export file and hands it over, or null when that failed.
 *
 * @callback HandOver
 * @param {ExportFormat} format - Format to export.
 * @returns {Promise<HandedExport|null>}
 */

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
 * Describes the two export formats of one project.
 *
 * @param {import('../db.js').Project} project - The project record.
 * @param {import('../db.js').Sample[]} samples - Samples of the project.
 * @returns {{ csv: ExportFormat, sqlite: ExportFormat }} The CSV and SQLite formats.
 */
function exportFormats(project, samples) {
  return {
    csv: { label: 'CSV', extension: 'csv', mimeType: 'text/csv', build: () => generateCSV(project, samples) },
    sqlite: {
      label: 'SQLite', extension: 'db', mimeType: 'application/x-sqlite3', build: () => generateSQLite(project, samples),
    },
  };
}

/**
 * Asks the one follow-up question for an export file that was handed over.
 *
 * @param {HandedExport} handed - The file and what happened to it.
 * @param {HandOver} handOver - Exports a format again; runs inside the tap.
 * @param {ExportFormat} csv - The CSV format, offered when the phone refused a .db share.
 * @returns {Promise<HandedExport|null>} The next export to follow (after Try
 *   again or Share as CSV instead), or null when there is nothing more to ask.
 * @remarks A finished share counts at once and needs no question. A closed
 * share screen is "not saved yet" with Try again as the main button. A
 * download gives no sign that the file was written, so the user is asked
 * (askIfDownloadSaved) and only "Yes, it saved" says the file is saved. The
 * app keeps no "exported" state, so nothing else is recorded.
 */
async function followUpExport({ format, name, outcome }, handOver, csv) {
  switch (outcome) {
    case SHARE_OUTCOME.SHARED:
      return null;
    case SHARE_OUTCOME.DISMISSED: {
      /** @type {{ value: 'retry'|'skip', result?: HandedExport|null }} */
      const { value, result } = await showChoiceDialog({
        title: `${format.label} file not saved yet`,
        message: NOT_SENT_MESSAGE,
        dismissValue: 'skip',
        choices: [
          { label: 'Try again', value: 'retry', primary: true, run: () => handOver(format) },
          { label: 'Not now', value: 'skip' },
        ],
      });
      return value === 'retry' ? result ?? null : null;
    }
    case SHARE_OUTCOME.DOWNLOADED:
    case SHARE_OUTCOME.REFUSED_DOWNLOADED: {
      const offerCsv = outcome === SHARE_OUTCOME.REFUSED_DOWNLOADED && format !== csv;
      const answer = await askIfDownloadSaved({
        title: `Did the ${format.label} file save?`,
        namePrefix: nameWithoutExtension(name),
        retry: () => handOver(format),
        ...(offerCsv
          ? { note: SQLITE_REFUSED_MESSAGE, other: { label: 'Share as CSV instead', run: () => handOver(csv) } }
          : {}),
      });
      if (answer.value === 'yes') {
        showToast(`${format.label} file saved.`);
        return null;
      }
      return answer.value === 'skip' ? null : answer.result ?? null;
    }
    case SHARE_OUTCOME.REFUSED:
    default:
      return null;
  }
}

/**
 * Shows a modal dialog that exports a project's samples as a CSV or SQLite file.
 *
 * The dialog shows the sample count, the two export buttons, and Cancel. A
 * file goes to the share sheet when the browser can share files, otherwise it
 * is downloaded. The dialog closes after an export, whether it worked or not.
 * A failed export is reported with a toast. A finished share needs nothing
 * more. A closed share screen shows "not saved yet" with Try again. A
 * download asks "Did the file save?" with Try again as the main button; for a
 * refused .db share that question also offers the CSV.
 *
 * @param {string} projectId - UUID of the project to export.
 * @returns {Promise<void>} Resolves when the dialog is showing, or when it is
 *   not shown (project not found, or a dialog is already open).
 * @remarks Dismissed by Cancel, Escape, a tap on the backdrop, or a route
 * change. The buttons are disabled while an export runs: a second share
 * request during an open share sheet is rejected by the browser. A browser
 * gives no sign whether a download was saved or cancelled, so the app never
 * says an export saved unless the share sheet took it or the user said so.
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
  const formats = exportFormats(project, samples);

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
   * Builds one export file, names it after the project and the moment of the
   * tap, and hands it over. A failure is reported with a toast.
   *
   * @type {HandOver}
   */
  async function handOver(format) {
    const name = `${baseName}_${exportStamp()}.${format.extension}`;
    try {
      return { format, name, outcome: await shareOrDownload(await format.build(), name, format.mimeType) };
    } catch (err) {
      showToast(`${format.label} export failed. Tap Export Data to try again.`, 'error');
      console.error(`${format.label} export error:`, err);
      return null;
    }
  }

  /**
   * Exports one format, closes the dialog, and then follows the file until
   * it is saved, the user stops, or an export fails.
   *
   * @param {ExportFormat} format - Format to export.
   * @returns {Promise<void>} Resolves when no more question is open.
   */
  async function runExport(format) {
    exportButtons.forEach((btn) => { btn.disabled = true; });
    let handed = await handOver(format);
    closeDialog();
    while (handed) handed = await followUpExport(handed, handOver, formats.csv);
  }

  cancelBtn.addEventListener('click', closeDialog);
  csvBtn.addEventListener('click', () => runExport(formats.csv));
  sqliteBtn.addEventListener('click', () => runExport(formats.sqlite));
}
