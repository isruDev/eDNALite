// js/views/project-dashboard.js
// Project dashboard: fields, sample list, and the scan, export, share, edit,
// and delete actions.
import { getProject, getSamplesByProject, deleteProject } from '../db.js';
import { clearElement, showView, showToast, formatDate } from '../ui.js';
import { projectSchema } from '../field-model.js';
import { navigate } from '../app.js';
import { showExportDialog } from './export-dialog.js';
import { shareTemplate, copySummary } from './template-actions.js';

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
 * @example
 * wireTwoTapConfirm(deleteBtn, 'Delete Project', () => deleteProject(projectId));
 */
export function wireTwoTapConfirm(button, label, onConfirm) {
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
  button.onclick = async () => {
    if (!button.classList.contains('confirming')) {
      button.classList.add('confirming');
      button.textContent = 'Tap again to confirm';
      disarmTimers.set(button, setTimeout(disarm, CONFIRM_WINDOW_MS));
      return;
    }
    disarm();
    await onConfirm();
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

  wireTwoTapConfirm(document.getElementById('delete-project-btn'), 'Delete Project', async () => {
    try {
      await deleteProject(projectId);
    } catch (err) {
      showToast('Project not deleted. Close other tabs that have eDNALite open, then try again.', 'error');
      console.error('Project delete error:', err);
      return;
    }
    showToast('Project deleted');
    navigate('#/');
  });

  showView('project-dashboard');
}
