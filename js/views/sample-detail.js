// js/views/sample-detail.js
// Sample detail view (read-only, with photo and delete actions) and the
// sample edit form.
import { getSample, getProject, updateSample, deleteSample } from '../db.js';
import { projectSchema } from '../field-model.js';
import {
  renderMetadataInputs, readSampleForm, submitOnce, enterMovesToNextField, readSampleEntries, sampleEntriesFromDraft,
} from './metadata-inputs.js';
import { guardFormState, readFormDraft, confirmLeave } from './unsaved-guard.js';
import { showView, showToast, vibrate, clearElement, formatDate } from '../ui.js';
import { navigate } from '../app.js';
import { capturePhoto } from '../photo.js';
import { askToSavePhoto } from './file-handover.js';
import { formatEditLogEntry } from '../edit-log.js';
import { formatCoordinates, utcOffsetAt } from '../util.js';
import { wireTwoTapConfirm } from './project-dashboard.js';

/**
 * Formats a datetime string for a datetime-local input (YYYY-MM-DDTHH:MM).
 *
 * @param {string} isoString - ISO 8601 datetime string.
 * @returns {string} Truncated to minute precision for datetime-local input compatibility.
 */
function toDatetimeLocalValue(isoString) {
  return isoString ? isoString.slice(0, 16) : '';
}

/**
 * Appends the sample's edit history list to a container. Does nothing when
 * the sample has never been edited.
 *
 * @param {HTMLElement} container - Element to append the history section to.
 * @param {import('../edit-log.js').EditLogEntry[]|undefined} editLog - The sample's edit log.
 * @param {import('../field-model.js').FieldDef[]} fields - Project fields, used to show labels instead of keys.
 * @returns {void}
 */
function renderEditHistory(container, editLog, fields) {
  if (!editLog || editLog.length === 0) return;
  const labels = Object.fromEntries(fields.map((f) => [f.key, f.label]));
  const section = document.createElement('section');
  section.id = 'edit-history';
  section.className = 'edit-history';
  const heading = document.createElement('h2');
  heading.textContent = 'Edit history';
  const list = document.createElement('ul');
  editLog.forEach((entry) => {
    const item = document.createElement('li');
    item.textContent = formatEditLogEntry(entry, labels);
    list.appendChild(item);
  });
  section.appendChild(heading);
  section.appendChild(list);
  container.appendChild(section);
}

/**
 * Renders the read-only sample detail view: sample ID, date and time, GPS,
 * one row per project field, the photo filename, and the edit history, with
 * Edit, Add or Retake Photo, and two-tap Delete.
 *
 * @param {string} sampleId - The ID of the sample to display.
 * @returns {Promise<void>}
 * @remarks A value stored under a field that was removed from the project is
 * not shown here; exports still include it.
 * @example
 * await renderSampleDetail('sample-abc');
 */
export async function renderSampleDetail(sampleId) {
  const sample = await getSample(sampleId);
  if (!sample) {
    showToast('Sample not found', 'error');
    navigate('#/');
    return;
  }
  const project = await getProject(sample.projectId);
  if (!project) {
    showToast('Project not found', 'error');
    navigate('#/');
    return;
  }
  const { title, fields } = projectSchema(project);

  const content = document.getElementById('sample-detail-content');
  clearElement(content);

  /**
   * Appends a labeled field row to the detail content container.
   *
   * @param {string} label - Display label for the field.
   * @param {string} value - Display value for the field.
   * @returns {void}
   */
  function addRow(label, value) {
    const row = document.createElement('div');
    row.className = 'detail-row';

    const lEl = document.createElement('span');
    lEl.className = 'detail-label';
    lEl.textContent = label;

    const vEl = document.createElement('span');
    vEl.className = 'detail-value';
    vEl.textContent = value;

    row.appendChild(lEl);
    row.appendChild(vEl);
    content.appendChild(row);
  }

  addRow('Sample ID', sample.sampleId);
  addRow('Date / Time', formatDate(sample.scannedAt));

  if (sample.latitude != null) {
    addRow('GPS Location', formatCoordinates(sample.latitude, sample.longitude, sample.gpsAccuracy));
  } else {
    addRow('GPS Location', 'No location recorded');
  }

  fields.forEach((field) => {
    const val = (sample.metadata || {})[field.key] || '';
    if (field.type === 'checkbox') {
      addRow(field.label, val === 'true' ? 'Yes' : 'No');
    } else {
      addRow(field.label, val);
    }
  });

  const hasPhoto = Boolean(sample.photoFilename);
  if (hasPhoto) addRow('Photo', sample.photoFilename);
  const photoBtn = document.createElement('button');
  photoBtn.type = 'button';
  photoBtn.className = 'btn-secondary';
  photoBtn.id = hasPhoto ? 'retake-photo-detail-btn' : 'add-photo-detail-btn';
  photoBtn.textContent = hasPhoto ? 'Retake Photo' : 'Add Photo';
  /**
   * Takes a photo, asks how to save it (download or share sheet) until it is
   * saved or the user taps Not now, then records its file name on the sample.
   *
   * @returns {Promise<void>} Resolves after the toast and re-render, or after
   *   the photo is cancelled or not saved.
   * @remarks The record names a photo only once it is saved: a closed share
   * sheet or Not now leaves the record as it was.
   */
  photoBtn.onclick = async () => {
    const file = await capturePhoto(title, sample.sampleId);
    if (!file) return;
    if (!(await askToSavePhoto(file))) {
      showToast(`Photo not saved to this phone. Tap ${photoBtn.textContent} to try again.`, 'warning');
      return;
    }
    try {
      await updateSample(sampleId, { photoFilename: file.name });
    } catch (err) {
      showToast('Photo not recorded. Check the free storage on this device, then try again.', 'error');
      console.error('Photo record error:', err);
      return;
    }
    showToast(hasPhoto ? 'Photo retaken' : 'Photo added');
    await renderSampleDetail(sampleId);
  };
  content.appendChild(photoBtn);

  renderEditHistory(content, sample.editLog, fields);

  const detailView = document.querySelector('[data-view="sample-detail"]');
  detailView.querySelector('.btn-back').onclick = () =>
    navigate(`#/project/${sample.projectId}`);

  document.getElementById('edit-sample-btn').onclick = () =>
    navigate(`#/sample/${sampleId}/edit`);

  wireTwoTapConfirm(document.getElementById('delete-sample-btn'), 'Delete Sample', async () => {
    try {
      await deleteSample(sampleId);
    } catch (err) {
      showToast('Sample not deleted. Close other tabs that have eDNALite open, then try again.', 'error');
      console.error('Sample delete error:', err);
      return;
    }
    showToast('Sample deleted');
    navigate(`#/project/${sample.projectId}`);
  });

  showView('sample-detail');
}

/**
 * Renders the sample edit form filled with the stored sample.
 *
 * The date and time and the metadata fields can be changed. The sample ID
 * and the GPS fix are shown read-only and saved unchanged.
 *
 * @param {string} sampleId - The ID of the sample to edit.
 * @returns {Promise<void>}
 * @remarks The form is guarded: Back with changed entries asks "Discard your
 * changes?", and a draft brings the entries back after a page reload. The
 * draft is dropped on a save and on Discard.
 * @example
 * await renderSampleEdit('sample-abc');
 */
export async function renderSampleEdit(sampleId) {
  const sample = await getSample(sampleId);
  if (!sample) {
    showToast('Sample not found', 'error');
    navigate('#/');
    return;
  }
  const project = await getProject(sample.projectId);
  if (!project) {
    showToast('Project not found', 'error');
    navigate('#/');
    return;
  }
  const { fields } = projectSchema(project);

  document.getElementById('edit-display-sample-id').textContent = sample.sampleId;
  const datetimeInput = document.getElementById('edit-sample-datetime');
  datetimeInput.value = toDatetimeLocalValue(sample.scannedAt);
  // The time the sample was stored with: a changed time gets a new UTC offset.
  const initialDatetime = datetimeInput.value;

  const gpsEl = document.getElementById('edit-gps-value');
  if (sample.latitude != null) {
    gpsEl.textContent = formatCoordinates(sample.latitude, sample.longitude, sample.gpsAccuracy);
    gpsEl.classList.remove('gps-warning');
  } else {
    gpsEl.textContent = 'No location recorded for this sample';
    gpsEl.classList.add('gps-warning');
  }

  const metaContainer = document.getElementById('edit-metadata-fields');
  renderMetadataInputs(metaContainer, fields, sample.metadata ?? {}, 'edit-field');

  // A draft left by a reload or by Keep editing replaces the stored values.
  const draft = readFormDraft();
  const restored = draft ? sampleEntriesFromDraft(draft.state) : null;
  const baseline = restored ? draft.baseline : readSampleEntries(metaContainer, datetimeInput);
  if (restored) {
    datetimeInput.value = restored.scannedAt;
    renderMetadataInputs(metaContainer, fields, restored.metadata, 'edit-field');
  }

  const editView = document.querySelector('[data-view="sample-edit"]');
  const guarded = guardFormState({
    root: editView,
    read: () => readSampleEntries(metaContainer, datetimeInput),
    baseline,
    title: 'Discard your changes?',
    message: 'Your changes to this sample will be lost.',
  });

  editView.querySelector('.btn-back').onclick = async () => {
    if (await confirmLeave()) navigate(`#/sample/${sampleId}`);
  };

  const form = document.getElementById('edit-sample-form');
  const saveBtn = form.querySelector('button[type="submit"]');
  saveBtn.disabled = false;
  enterMovesToNextField(form);

  form.onsubmit = (e) => {
    e.preventDefault();
    return submitOnce(saveBtn, async () => {
      const values = readSampleForm(metaContainer, fields, datetimeInput);
      if (!values) return false;

      const updates = {
        sampleId: sample.sampleId,
        scannedAt: values.scannedAt,
        latitude: sample.latitude,
        longitude: sample.longitude,
        gpsAccuracy: sample.gpsAccuracy,
        metadata: values.metadata,
      };
      // A changed sampling time gets the offset of this device's zone; an
      // unchanged one keeps the offset it was saved with.
      if (values.scannedAt !== initialDatetime) updates.scannedAtOffset = utcOffsetAt(values.scannedAt);
      try {
        await updateSample(sampleId, updates);
      } catch (err) {
        showToast('Changes not saved. Check the free storage on this device, then tap Save Changes again.', 'error');
        console.error('Sample update error:', err);
        return false;
      }
      guarded.saved();

      vibrate(50);
      showToast('Sample updated');
      navigate(`#/sample/${sampleId}`);
      return true;
    });
  };

  showView('sample-edit');
}
