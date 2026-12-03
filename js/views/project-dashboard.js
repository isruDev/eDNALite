// js/views/project-dashboard.js
// Project dashboard: fields, sample list, and the scan, export, share, edit,
// and delete actions.
import { getProject, getSamplesByProject, deleteProject } from '../db.js';
import { clearElement, showView, showToast, formatDate } from '../ui.js';
import { projectSchema } from '../field-model.js';
import { navigate } from '../app.js';
import { showExportDialog } from './export-dialog.js';
import { shareTemplate, copySummary } from './template-actions.js';
import { confirmDestructive, CONFIRM_MIN_GAP_MS } from './confirm-dialog.js';

/** How long an armed two-tap button waits for its second tap. Matches the CSS countdown. */
const CONFIRM_WINDOW_MS = 5000;

/**
 * Pending disarm timer per armed button.
 *
 * @type {WeakMap<HTMLButtonElement, ReturnType<typeof setTimeout>>}
 */
const disarmTimers = new WeakMap();

/**
 * Makes a button act only on its second tap: the first tap arms it for
 * CONFIRM_WINDOW_MS and shows "Tap again to confirm".
 *
 * @param {HTMLButtonElement} button - The button. Its click handler is replaced.
 * @param {string} label - Text shown while the button is not armed.
 * @param {() => Promise<void>} onConfirm - Runs on the second tap.
 * @returns {void}
 * @remarks The button stays in the page between visits, so each call disarms
 * it first: a button armed for one record is never armed for the next one.
 * A second tap within CONFIRM_MIN_GAP_MS of the first is ignored, so a
 * double tap only arms the button.
 * @example
 * wireTwoTapConfirm(deleteBtn, 'Delete Sample', () => deleteSample(sampleId));
 */
export function wireTwoTapConfirm(button, label, onConfirm) {
  let armedAt = 0;

  /**
   * Returns the button to its resting state and cancels the pending timer.
   *
   * @returns {void}
   */
  const disarm = () => {
    clearTimeout(disarmTimers.get(button));
    disarmTimers.delete(button);
    button.classList.remove('confirming');
    button.textContent = label;
  };

  disarm();
  /**
   * Arms the button on the first tap; confirms on a later tap.
   *
   * @returns {Promise<void>} Resolves when onConfirm has finished, or at once.
   */
  button.onclick = async () => {
    if (!button.classList.contains('confirming')) {
      armedAt = Date.now();
      button.classList.add('confirming');
      button.textContent = 'Tap again to confirm';
      disarmTimers.set(button, setTimeout(disarm, CONFIRM_WINDOW_MS));
      return;
    }
    if (Date.now() - armedAt < CONFIRM_MIN_GAP_MS) return;
    disarm();
    await onConfirm();
  };
}

/**
 * Builds the question of the Delete Project dialog.
 *
 * @param {string} title - Project title.
 * @param {number} sampleCount - Number of samples the project holds.
 * @returns {string} For example 'Delete Creek and its 12 samples? This cannot be undone.'.
 */
function deleteProjectMessage(title, sampleCount) {
  if (sampleCount === 0) return `Delete ${title}? It has no samples. This cannot be undone.`;
  const samples = sampleCount === 1 ? '1 sample' : `${sampleCount} samples`;
  return `Delete ${title} and its ${samples}? This cannot be undone.`;
}

/**
 * Wires the Delete Project button: it opens a confirm dialog that names the
 * project and its sample count, and deletes only when the user confirms.
 *
 * @param {HTMLButtonElement} button - The Delete Project button. Its click handler is replaced.
 * @param {string} projectId - ID of the project to delete.
 * @param {string} title - Project title shown in the question.
 * @param {number} sampleCount - Number of samples shown in the question.
 * @returns {void}
 * @remarks Taps while the dialog is open do not open a second one.
 */
function wireDeleteProject(button, projectId, title, sampleCount) {
  let asking = false;
  /**
   * Asks for confirmation, then deletes the project and goes home.
   *
   * @returns {Promise<void>} Resolves when the dialog closed and any delete finished.
   */
  button.onclick = async () => {
    if (asking) return;
    asking = true;
    let confirmed;
    try {
      confirmed = await confirmDestructive({
        title: 'Delete project?',
        message: deleteProjectMessage(title, sampleCount),
        confirmLabel: 'Delete',
      });
    } finally {
      asking = false;
    }
    if (!confirmed) return;
    try {
      await deleteProject(projectId);
    } catch (err) {
      showToast('Project not deleted. Close other tabs that have eDNALite open, then try again.', 'error');
      console.error('Project delete error:', err);
      return;
    }
    showToast('Project deleted');
    navigate('#/');
  };
}

/** How many metadata values a sample card previews. */
const PREVIEW_VALUE_COUNT = 2;

/**
 * Builds a sample card: a link to the sample's detail view showing its ID,
 * sampling time, and first metadata values.
 *
 * @param {import('../db.js').Sample} sample - The sample to summarize.
 * @param {Record<string, string>} labels - Field labels by field key.
 * @returns {HTMLAnchorElement} The card.
 * @remarks A value whose field was removed from the project is previewed under its key.
 */
function buildSampleCard(sample, labels) {
  const card = document.createElement('a');
  card.className = 'sample-card';
  card.href = `#/sample/${sample.id}`;

  const idEl = document.createElement('strong');
  idEl.textContent = sample.sampleId;
  card.appendChild(idEl);

  const dateEl = document.createElement('span');
  dateEl.className = 'sample-date';
  dateEl.textContent = formatDate(sample.scannedAt);
  card.appendChild(dateEl);

  const previewFields = Object.entries(sample.metadata || {}).slice(0, PREVIEW_VALUE_COUNT);
  if (previewFields.length > 0) {
    const preview = document.createElement('p');
    preview.className = 'sample-preview';
    preview.textContent = previewFields.map(([k, v]) => `${labels[k] ?? k}: ${v}`).join(' \u00b7 ');
    card.appendChild(preview);
  }
  return card;
}

/**
 * Renders the project dashboard: title, field tags, sample count, one card
 * per sample (newest first), and the scan, export, share, edit, and delete
 * actions. Export is disabled while the project has no samples.
 *
 * @param {string} projectId - The ID of the project to display.
 * @returns {Promise<void>}
 * @example
 * await renderProjectDashboard('proj-abc123');
 */
export async function renderProjectDashboard(projectId) {
  const project = await getProject(projectId);
  if (!project) {
    showToast('Project not found', 'error');
    navigate('#/');
    return;
  }
  const schema = projectSchema(project);
  const { title, fields } = schema;
  const samples = await getSamplesByProject(projectId);

  document.getElementById('dashboard-title').textContent = title;

  const fieldsContainer = document.getElementById('dashboard-fields');
  clearElement(fieldsContainer);
  fields.forEach((field) => {
    const tag = document.createElement('span');
    tag.className = 'field-tag';
    tag.textContent = field.label;
    fieldsContainer.appendChild(tag);
  });

  document.getElementById('share-template-btn').onclick = () => shareTemplate(schema);
  document.getElementById('copy-summary-btn').onclick = () => copySummary(schema);

  document.getElementById('sample-count').textContent =
    samples.length === 1 ? '1 sample' : `${samples.length} samples`;

  const exportBtn = document.getElementById('export-btn');
  exportBtn.disabled = samples.length === 0;
  exportBtn.onclick = () => showExportDialog(projectId);

  const labels = Object.fromEntries(fields.map((f) => [f.key, f.label]));
  const sampleList = document.getElementById('sample-list');
  clearElement(sampleList);
  samples.forEach((sample) => sampleList.appendChild(buildSampleCard(sample, labels)));

  document.querySelector('[data-view="project-dashboard"] .btn-back').onclick = () => navigate('#/');
  document.getElementById('scan-btn').onclick = () => navigate(`#/project/${projectId}/scan`);
  document.getElementById('edit-project-btn').onclick = () =>
    navigate(`#/project/${projectId}/edit`);

  wireDeleteProject(document.getElementById('delete-project-btn'), projectId, title, samples.length);

  showView('project-dashboard');
}
