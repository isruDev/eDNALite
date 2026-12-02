// js/views/sample-detail.js
import { getSample, getProject, updateSample, deleteSample } from '../db.js';
import { projectSchema } from '../field-model.js';
import { renderMetadataInputs, readSampleForm, submitOnce } from './metadata-inputs.js';
import { showView, showToast, vibrate, clearElement, formatDate } from '../ui.js';
import { navigate } from '../app.js';
import { capturePhoto, savePhotoToDevice } from '../photo.js';
import { formatEditLogEntry } from '../edit-log.js';
import { formatCoordinates } from '../util.js';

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
  const labels = Object.fromEntries(fields.map((f) => [f.key, f.label]));
  if (!editLog || editLog.length === 0) return;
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
 * Renders the sample detail read-only view.
 *
 * Displays all recorded fields for a sample including GPS, datetime, and
 * custom metadata. Provides edit, delete, and back navigation.
 *
 * @param {string} sampleId - The ID of the sample to display.
 * @returns {Promise<void>}
 * @example
 *   await renderSampleDetail('sample-abc');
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
  photoBtn.onclick = async () => {
    const file = await capturePhoto(title, sample.sampleId);
    if (!file) return;
    try {
      await savePhotoToDevice(file);
      await updateSample(sampleId, { photoFilename: file.name });
    } catch (err) {
      showToast('Photo not saved. Check the free storage on this device, then try again.', 'error');
      console.error('Photo save error:', err);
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

  const deleteSampleBtn = document.getElementById('delete-sample-btn');
  let deleteSampleTimeout = null;

  deleteSampleBtn.onclick = async () => {
    if (deleteSampleBtn.classList.contains('confirming')) {
      clearTimeout(deleteSampleTimeout);
      deleteSampleBtn.classList.remove('confirming');
      deleteSampleBtn.textContent = 'Delete Sample';

      try {
        await deleteSample(sampleId);
      } catch (err) {
        showToast('Sample not deleted. Close other tabs that have eDNALite open, then try again.', 'error');
        console.error('Sample delete error:', err);
        return;
      }
      showToast('Sample deleted');
      navigate(`#/project/${sample.projectId}`);
      return;
    }

    deleteSampleBtn.classList.add('confirming');
    deleteSampleBtn.textContent = 'Tap again to confirm';

    deleteSampleTimeout = setTimeout(() => {
      deleteSampleBtn.classList.remove('confirming');
      deleteSampleBtn.textContent = 'Delete Sample';
    }, 5000);
  };

  showView('sample-detail');
}

/**
 * Renders the sample edit form pre-populated with existing sample data.
 *
 * Allows editing of datetime and custom metadata fields. Sample ID remains
 * read-only. GPS data from the original sample is displayed but not re-captured.
 *
 * @param {string} sampleId - The ID of the sample to edit.
 * @returns {Promise<void>}
 * @example
 *   await renderSampleEdit('sample-abc');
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
  document.getElementById('edit-sample-datetime').value = toDatetimeLocalValue(sample.scannedAt);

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

  const editView = document.querySelector('[data-view="sample-edit"]');
  editView.querySelector('.btn-back').onclick = () =>
    navigate(`#/sample/${sampleId}`);

  const datetimeInput = document.getElementById('edit-sample-datetime');
  const form = document.getElementById('edit-sample-form');
  const saveBtn = form.querySelector('button[type="submit"]');
  saveBtn.disabled = false;

  form.onsubmit = (e) => {
    e.preventDefault();
    return submitOnce(saveBtn, async () => {
      const values = readSampleForm(metaContainer, fields, datetimeInput);
      if (!values) return false;

      try {
        await updateSample(sampleId, {
          sampleId: sample.sampleId,
          scannedAt: values.scannedAt,
          latitude: sample.latitude,
          longitude: sample.longitude,
          gpsAccuracy: sample.gpsAccuracy,
          metadata: values.metadata,
        });
      } catch (err) {
        showToast('Changes not saved. Check the free storage on this device, then tap Save Changes again.', 'error');
        console.error('Sample update error:', err);
        return false;
      }

      vibrate(50);
      showToast('Sample updated');
      navigate(`#/sample/${sampleId}`);
      return true;
    });
  };

  showView('sample-edit');
}
