// js/views/sample-entry.js
// Scan view: read a sample ID (camera or typed), offer a site photo, then
// record the sample's date, GPS fix, and metadata.
import { getProject, getSample, getSampleBySampleId, createSample, updateSample } from '../db.js';
import { noteSampleSaved } from './backup-banner.js';
import { projectSchema } from '../field-model.js';
import {
  renderMetadataInputs, readSampleForm, submitOnce, enterMovesToNextField, readSampleEntries, sampleEntriesFromDraft,
} from './metadata-inputs.js';
import { guardFormState, readFormDraft, dropFormDraft, confirmLeave } from './unsaved-guard.js';
import { showView, showToast, confirmDialog, vibrate } from '../ui.js';
import { navigate } from '../app.js';
import { startScanner, stopScanner } from '../scanner.js';
import { getCurrentPosition, getGpsStatus, onGpsChange, restartGpsWatch, GPS_LOCK_THRESHOLD_M } from '../gps.js';
import { capturePhoto } from '../photo.js';
import { askToSavePhoto } from './file-handover.js';
import { formatCoordinates, utcOffsetAt } from '../util.js';

/**
 * A GPS fix as the entry form shows and saves it.
 *
 * @typedef {object} FormFix
 * @property {number} latitude - Decimal degrees.
 * @property {number} longitude - Decimal degrees.
 * @property {number} accuracy - Accuracy radius in metres.
 * @property {boolean} [stale] - True when the GPS module flags the fix as old.
 *   A missing flag counts as fresh.
 */

/**
 * Builds the form's fix from a GPS status.
 *
 * @param {{ latitude: number|null, longitude: number|null, accuracy: number|null, stale?: boolean }} status - GPS status.
 * @returns {FormFix|null} The fix, or null when the status has no coordinates.
 */
function fixFromStatus(status) {
  if (status.latitude === null || status.longitude === null) return null;
  return {
    latitude: status.latitude,
    longitude: status.longitude,
    accuracy: status.accuracy ?? 0,
    stale: status.stale === true,
  };
}

/**
 * The entry form's entries, as stored in a draft.
 *
 * @typedef {object} EntryFormState
 * @property {string} sampleId - The scanned or typed sample ID.
 * @property {string|null} existingId - UUID of the sample the form updates, or null for a new sample.
 * @property {string} scannedAt - Date and time as in the datetime-local input.
 * @property {Record<string, string>} metadata - Metadata control values by field key.
 * @property {boolean} useLiveGps - True when the live GPS fix is saved (new sample, or after Retake GPS).
 * @property {string|null} photoName - File name of the form's photo, or null.
 */

/**
 * The photo of the entry form on screen, kept in memory so Keep editing after
 * Android Back reopens the form with it. A page reload loses it: a File does
 * not fit in a localStorage draft.
 *
 * @type {File|null}
 */
let draftPhoto = null;

/**
 * Checks entry form entries read back from a stored draft.
 *
 * @param {unknown} state - Draft state from storage.
 * @returns {EntryFormState|null} The entries, or null when the draft is damaged.
 */
function entryStateFromDraft(state) {
  const entries = sampleEntriesFromDraft(state);
  if (!entries) return null;
  const { sampleId, existingId, useLiveGps, photoName } = /** @type {Record<string, unknown>} */ (state);
  if (typeof sampleId !== 'string' || !sampleId) return null;
  if (existingId !== null && typeof existingId !== 'string') return null;
  if (typeof useLiveGps !== 'boolean') return null;
  if (photoName !== null && typeof photoName !== 'string') return null;
  return { ...entries, sampleId, existingId, useLiveGps, photoName };
}

/**
 * Reads the entries of the scan route's draft, and drops a draft whose new
 * sample is already stored.
 *
 * @param {string} projectId - UUID of the project the scan route belongs to.
 * @param {import('./unsaved-guard.js').FormDraft} draft - Draft from readFormDraft.
 * @returns {Promise<EntryFormState|null>} The entries to reopen the form with,
 *   or null when the draft is damaged or was dropped.
 * @remarks A draft of a new sample (existingId null) is written only after the
 * duplicate check found no stored sample with its ID. When that ID is stored
 * now, the save went through but the draft's removal was lost: Chromium writes
 * localStorage to disk some seconds after a change, and Android can kill the
 * browser in between. Such a draft would turn every later Scan Sample into
 * "already exists... Update?", so it is dropped and the camera starts.
 */
async function liveEntryDraft(projectId, draft) {
  const state = entryStateFromDraft(draft.state);
  if (!state || state.existingId !== null) return state;
  if (!(await getSampleBySampleId(projectId, state.sampleId))) return state;
  dropFormDraft();
  return null;
}

/**
 * Unsubscribe handle for the entry form's live GPS listener, or null when the
 * form is not listening.
 *
 * @type {(() => void)|null}
 */
let unsubscribeFormGps = null;

/**
 * Cleanup for the visit to the scan view that is in progress, or null when
 * there is none.
 *
 * @type {(() => Promise<void>)|null}
 */
let endVisit = null;

/**
 * Stops the entry form's live GPS updates, if any are active.
 *
 * @returns {void}
 */
function stopFormGpsUpdates() {
  if (unsubscribeFormGps) {
    unsubscribeFormGps();
    unsubscribeFormGps = null;
  }
}

/**
 * Ends the visit in progress: stops the camera and the form's GPS updates and
 * removes the photo prompt. Does nothing when no visit is in progress.
 *
 * @returns {Promise<void>} Resolves when the camera is released.
 */
async function leaveEntryView() {
  if (!endVisit) return;
  const end = endVisit;
  endVisit = null;
  await end();
}

/**
 * Writes the GPS status line in the entry form and toggles the warning style.
 *
 * @param {HTMLElement} gpsEl - The #gps-value element.
 * @param {FormFix|null} position - Current fix, or null.
 * @param {'acquiring'|'unavailable'} [emptyReason='unavailable'] - Message shown when position is null.
 * @returns {void}
 * @remarks A stale fix (the GPS has stopped reporting new positions) and a
 * fix worse than GPS_LOCK_THRESHOLD_M are shown with a warning so the user
 * can wait for a new fix or press Retake GPS.
 */
function renderGpsValue(gpsEl, position, emptyReason = 'unavailable') {
  if (!position) {
    gpsEl.textContent = emptyReason === 'acquiring'
      ? 'Acquiring GPS...'
      : 'Location unavailable -- GPS not captured';
    gpsEl.classList.add('gps-warning');
    return;
  }
  const coords = formatCoordinates(position.latitude, position.longitude, position.accuracy);
  if (position.stale) {
    gpsEl.textContent = `${coords} -- not updated recently, wait or retake`;
    gpsEl.classList.add('gps-warning');
  } else if (position.accuracy > GPS_LOCK_THRESHOLD_M) {
    gpsEl.textContent = `${coords} -- low accuracy, wait or retake`;
    gpsEl.classList.add('gps-warning');
  } else {
    gpsEl.textContent = coords;
    gpsEl.classList.remove('gps-warning');
  }
}

/**
 * Writes the coordinates stored with a sample in the entry form's GPS line.
 *
 * @param {HTMLElement} gpsEl - The #gps-value element.
 * @param {{ latitude?: number|null, longitude?: number|null, gpsAccuracy?: number|null }} sample - The stored sample.
 * @returns {void}
 * @remarks Used when the form updates a sample: its coordinates stay until
 * the user taps Retake GPS.
 */
function renderStoredGpsValue(gpsEl, sample) {
  if (typeof sample.latitude === 'number' && typeof sample.longitude === 'number') {
    gpsEl.textContent = formatCoordinates(sample.latitude, sample.longitude, sample.gpsAccuracy ?? 0);
    gpsEl.classList.remove('gps-warning');
    return;
  }
  gpsEl.textContent = 'No location recorded for this sample. Tap Retake GPS to add one.';
  gpsEl.classList.add('gps-warning');
}

/**
 * Removes the photo prompt from the page, if one is showing.
 *
 * @returns {void}
 * @remarks The prompt is appended to the view container, which stays in the
 * page between visits.
 */
function removePhotoPrompt() {
  const prompt = document.getElementById('photo-prompt');
  if (prompt) prompt.remove();
}

/**
 * Puts back the photo name a sample had before this save, after the user
 * chose not to save the new photo: the record must not name a file that is
 * on no phone.
 *
 * @param {string} id - UUID of the stored sample.
 * @param {string|null} previousName - Photo filename the sample had before, or null.
 * @returns {Promise<void>} Resolves when the name is put back, or the write failed (logged).
 */
async function forgetUnsavedPhoto(id, previousName) {
  try {
    await updateSample(id, { photoFilename: previousName });
  } catch (err) {
    console.error('Photo name reset error:', err);
  }
}

/**
 * Formats a Date object into a datetime-local input value string (YYYY-MM-DDTHH:MM).
 *
 * @param {Date} date - The date to format.
 * @returns {string} Formatted datetime string suitable for datetime-local input value.
 */
function toDatetimeLocalValue(date) {
  /**
   * Pads a date part to two digits.
   *
   * @param {number} n - Month, day, hour, or minute.
   * @returns {string} Two-digit string.
   */
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Builds the form for typing a sample ID.
 *
 * @param {(sampleId: string) => void} onSampleId - Called with the trimmed ID. Blank input is ignored.
 * @returns {HTMLFormElement} The form; its input has id "manual-sample-id".
 * @remarks A form, so the keyboard Go key submits like the Submit button.
 * Autocorrect, autocapitalize, and autofill are off: they change typed IDs.
 */
function buildManualIdForm(onSampleId) {
  const form = document.createElement('form');
  form.className = 'manual-id-form';
  form.noValidate = true;

  const input = document.createElement('input');
  input.type = 'text';
  input.id = 'manual-sample-id';
  input.placeholder = 'Enter Sample ID';
  input.setAttribute('aria-label', 'Sample ID');
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('autocorrect', 'off');
  input.setAttribute('autocapitalize', 'off');
  input.setAttribute('spellcheck', 'false');
  input.setAttribute('enterkeyhint', 'go');

  const submitBtn = document.createElement('button');
  submitBtn.type = 'submit';
  submitBtn.className = 'btn-primary';
  submitBtn.textContent = 'Submit';

  form.onsubmit = (e) => {
    e.preventDefault();
    const sampleId = input.value.trim();
    if (sampleId) onSampleId(sampleId);
  };

  form.append(input, submitBtn);
  return form;
}

/**
 * Renders the sample entry view for a project, starting the QR scanner.
 *
 * Presents the camera viewfinder and a manual entry fallback. On successful
 * scan or manual entry, shows a photo prompt then transitions to the metadata form.
 *
 * @param {string} projectId - The ID of the project receiving the sample.
 * @returns {Promise<void>}
 * @remarks The camera, the form's GPS listener, and the photo prompt are
 * released on every way out: the Back button, Cancel, a save, and any route
 * change (the system back button or back gesture runs no handler of this view).
 * When the route has a form draft (a reload, or Keep editing after a route
 * change), the entry form opens from it and the camera does not start.
 * @example
 * await renderSampleEntry('abc-123');
 */
export async function renderSampleEntry(projectId) {
  await leaveEntryView();

  const project = await getProject(projectId);
  if (!project) {
    showToast('Project not found', 'error');
    navigate('#/');
    return;
  }
  const { title, fields } = projectSchema(project);

  showView('sample-entry');

  const scannerContainer = document.getElementById('scanner-container');
  scannerContainer.style.display = '';
  document.getElementById('sample-form').style.display = 'none';
  const readerEl = document.getElementById('qr-reader');
  readerEl.innerHTML = '';
  readerEl.hidden = false;
  const manualBtn = document.getElementById('manual-entry-btn');
  manualBtn.hidden = false;
  scannerContainer.querySelector('.manual-id-form')?.remove();
  removePhotoPrompt();

  /** @type {import('../scanner.js').Scanner|null} */
  let scannerInstance = null;
  // True once the camera is no longer wanted (manual entry, an accepted ID,
  // or leaving): a camera that finishes starting afterwards is stopped, and
  // its error text does not overwrite the manual input.
  let scannerUnwanted = false;
  // True once a sample ID is accepted: the camera reports the same code on
  // every frame until it stops, and Submit can be tapped twice.
  let sampleIdAccepted = false;

  /**
   * Stops the camera scanner if it is running.
   *
   * @returns {Promise<void>}
   */
  const releaseScanner = async () => {
    if (scannerInstance) {
      const instance = scannerInstance;
      scannerInstance = null;
      await stopScanner(instance);
    }
  };

  /**
   * Takes the first scanned or typed sample ID: stops the camera and shows
   * the photo prompt. Later calls in the same visit are ignored.
   *
   * @param {string} sampleId - The sample identifier.
   * @returns {Promise<void>}
   */
  const handleSampleId = async (sampleId) => {
    if (sampleIdAccepted) return;
    sampleIdAccepted = true;
    scannerUnwanted = true;
    await releaseScanner();
    scannerContainer.style.display = 'none';
    showPhotoPrompt(projectId, title, sampleId, fields);
  };

  /**
   * Ends this visit when the route changes.
   *
   * @returns {void}
   */
  const onRouteChange = () => { leaveEntryView(); };

  endVisit = async () => {
    window.removeEventListener('hashchange', onRouteChange);
    scannerUnwanted = true;
    sampleIdAccepted = true;
    stopFormGpsUpdates();
    removePhotoPrompt();
    await releaseScanner();
  };
  window.addEventListener('hashchange', onRouteChange);

  // Handlers are attached before the scanner starts: starting (or failing to
  // start) the camera can take seconds, and manual entry must work meanwhile.
  document.querySelector('[data-view="sample-entry"] .btn-back').onclick = async () => {
    if (!(await confirmLeave())) return;
    await leaveEntryView();
    navigate(`#/project/${projectId}`);
  };

  // A draft left by a reload or by Keep editing reopens the form, not the camera.
  const draft = readFormDraft();
  const restored = draft ? await liveEntryDraft(projectId, draft) : null;
  if (restored) {
    sampleIdAccepted = true;
    scannerUnwanted = true;
    scannerContainer.style.display = 'none';
    const photo = restored.photoName && draftPhoto?.name === restored.photoName ? draftPhoto : null;
    await renderEntryForm(projectId, fields, restored.sampleId, restored.existingId ?? undefined, photo, title, draft);
    return;
  }

  // The form is a sibling of #qr-reader, never a child: the scanner library
  // empties #qr-reader when it stops, which can be seconds after this tap on
  // a phone whose camera is still starting.
  manualBtn.onclick = () => {
    scannerUnwanted = true;
    releaseScanner();
    readerEl.hidden = true;
    manualBtn.hidden = true;
    const manualForm = buildManualIdForm(handleSampleId);
    scannerContainer.insertBefore(manualForm, manualBtn);
    manualForm.querySelector('input').focus();
  };

  const started = await startScanner(
    'qr-reader',
    handleSampleId,
    (errMsg) => {
      if (!scannerUnwanted) readerEl.textContent = errMsg;
    }
  );

  if (scannerUnwanted) {
    await stopScanner(started);
  } else {
    scannerInstance = started;
  }
}

/**
 * Shows an optional photo capture prompt between QR scan and metadata form.
 *
 * @param {string} projectId - The project ID.
 * @param {string} projectTitle - The parsed project title.
 * @param {string} sampleId - The scanned sample identifier.
 * @param {import('../field-model.js').FieldDef[]} fields - Project metadata fields.
 * @returns {void}
 */
function showPhotoPrompt(projectId, projectTitle, sampleId, fields) {
  const container = document.querySelector('[data-view="sample-entry"]');

  const prompt = document.createElement('div');
  prompt.id = 'photo-prompt';
  prompt.className = 'photo-prompt';
  prompt.innerHTML = `
    <p>Take a site photo?</p>
    <div class="photo-prompt-actions">
      <button type="button" class="btn-primary" id="take-photo-btn">Take Photo</button>
      <button type="button" class="btn-secondary" id="skip-photo-btn">Not Now</button>
    </div>
  `;
  container.appendChild(prompt);

  /**
   * Removes the prompt and proceeds to the entry form.
   *
   * @param {File|null} file - The captured photo file, or null if skipped.
   * @returns {Promise<void>}
   * @remarks Does nothing when the prompt is already gone (the user left the
   * view while the camera app was open).
   */
  const proceedToForm = async (file) => {
    if (!prompt.isConnected) return;
    prompt.remove();
    await renderEntryForm(projectId, fields, sampleId, undefined, file, projectTitle);
  };

  prompt.querySelector('#take-photo-btn').onclick = async () => {
    await proceedToForm(await capturePhoto(projectTitle, sampleId));
  };

  prompt.querySelector('#skip-photo-btn').onclick = () => proceedToForm(null);
}

/**
 * Renders the metadata entry form for a sample, pre-filling fields if editing.
 *
 * Handles duplicate sample ID detection, GPS capture, field rendering,
 * photo section, and save/cancel actions.
 *
 * @remarks An update never blanks a stored value by default: the metadata
 * controls start with the stored values, so a value becomes empty only when
 * the user clears it, the date and time start at the stored sampling time,
 * and the stored coordinates are kept when the form has no GPS fix.
 *
 * @param {string} projectId - The ID of the parent project.
 * @param {import('../field-model.js').FieldDef[]} fields - Metadata fields defined by the project.
 * @param {string} sampleId - The scanned or manually entered sample identifier.
 * @param {string} [existingId] - When provided, the form updates the existing sample instead of creating one.
 * @param {File|null} [photoFile=null] - Captured photo file, or null if no photo.
 * @param {string} [projectTitle=''] - The project title for photo filename generation.
 * @param {import('./unsaved-guard.js').FormDraft|null} [draft=null] - Draft to
 *   restore (after a reload or Keep editing); its entries replace the defaults.
 * @returns {Promise<void>}
 * @remarks The form is guarded: Back or Cancel with entries asks "Discard this
 * sample?" (an update: "Discard your changes?"), and a draft brings the
 * entries back after a page reload. A photo counts as an entry. The draft is
 * dropped once the sample is stored and on Discard.
 * @example
 * await renderEntryForm(project.id, schema.fields, 'S-001', undefined, photoFile, schema.title);
 */
export async function renderEntryForm(projectId, fields, sampleId, existingId, photoFile = null, projectTitle = '', draft = null) {
  const restored = draft ? entryStateFromDraft(draft.state) : null;
  /** @type {import('../db.js').Sample|null|undefined} The stored sample this form updates, if any. */
  let existing = null;
  if (existingId) {
    existing = await getSample(existingId);
  } else {
    const dup = await getSampleBySampleId(projectId, sampleId);
    if (dup) {
      const proceed = await confirmDialog(
        `Sample "${sampleId}" already exists in this project. Update the existing record?`
      );
      if (proceed) {
        existingId = dup.id;
        existing = dup;
      } else {
        navigate(`#/project/${projectId}`);
        return;
      }
    }
  }

  const form = document.getElementById('sample-form');
  form.style.display = '';

  document.getElementById('display-sample-id').textContent = sampleId;
  const datetimeInput = document.getElementById('sample-datetime');
  // An update keeps the original sampling time; Retake Time sets it to now.
  datetimeInput.value = existing?.scannedAt || toDatetimeLocalValue(new Date());
  const initialDatetime = datetimeInput.value;
  document.getElementById('retake-time-btn').onclick = () => {
    datetimeInput.value = toDatetimeLocalValue(new Date());
  };

  // An update keeps the stored coordinates, like the sampling time: the live
  // fix is used only for a new sample or after Retake GPS.
  const initialUseLiveGps = !existing;
  let useLiveGps = restored ? restored.useLiveGps : initialUseLiveGps;
  const gpsEl = document.getElementById('gps-value');
  /** @type {FormFix|null} */
  let position = null;
  if (useLiveGps) {
    const fix = await getCurrentPosition();
    const status = getGpsStatus();
    position = fix ? { ...fix, stale: status.stale === true } : null;
    renderGpsValue(gpsEl, position, status.state === 'waiting' ? 'acquiring' : 'unavailable');
  } else {
    renderStoredGpsValue(gpsEl, existing);
  }

  stopFormGpsUpdates();
  unsubscribeFormGps = onGpsChange((status) => {
    if (!useLiveGps) return;
    position = fixFromStatus(status);
    renderGpsValue(gpsEl, position, status.state === 'waiting' ? 'acquiring' : 'unavailable');
  });
  document.getElementById('retake-gps-btn').onclick = () => {
    useLiveGps = true;
    position = null;
    renderGpsValue(gpsEl, null, 'acquiring');
    restartGpsWatch();
  };

  const metaContainer = document.getElementById('metadata-fields');
  renderMetadataInputs(metaContainer, fields, existing?.metadata ?? {});

  /** @type {File|null} The form's photo, saved with the sample. */
  let currentPhoto = photoFile;
  draftPhoto = photoFile;

  /**
   * Reads the form's entries for the unsaved check and the draft.
   *
   * @returns {EntryFormState} The entries.
   */
  const readEntryState = () => ({
    sampleId,
    existingId: existingId ?? null,
    ...readSampleEntries(metaContainer, datetimeInput),
    useLiveGps,
    photoName: currentPhoto ? currentPhoto.name : null,
  });

  // The baseline has no photo: a photo taken at the prompt is an entry.
  const baseline = restored
    ? draft.baseline
    : { ...readEntryState(), useLiveGps: initialUseLiveGps, photoName: null };
  if (restored) {
    datetimeInput.value = restored.scannedAt;
    renderMetadataInputs(metaContainer, fields, restored.metadata);
    if (restored.photoName && !photoFile) {
      showToast('Your entries are back, but not the photo. Tap Add Photo to take it again.', 'warning');
    }
  }

  // The photo section is a sibling of #metadata-fields, so rendering the
  // fields does not replace the section of the previous sample.
  const previousSection = document.getElementById('photo-section');
  if (previousSection) previousSection.remove();

  const photoSection = document.createElement('div');
  photoSection.id = 'photo-section';
  photoSection.className = 'form-field';

  /**
   * Builds a secondary button for the photo section.
   *
   * @param {string} text - Button label.
   * @param {string} [id] - Element id.
   * @returns {HTMLButtonElement} The button.
   */
  const photoButton = (text, id) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-secondary';
    btn.textContent = text;
    if (id) btn.id = id;
    return btn;
  };

  /**
   * Opens the camera and, when a picture is taken, makes it the form's photo.
   *
   * @returns {Promise<void>}
   */
  const takePhoto = async () => {
    const file = await capturePhoto(projectTitle, sampleId);
    if (file) {
      currentPhoto = file;
      draftPhoto = file;
      renderPhotoSection();
      guarded.persist();
    }
  };

  /**
   * Renders the photo section content based on current photo state.
   *
   * @returns {void}
   */
  function renderPhotoSection() {
    photoSection.innerHTML = '';
    if (!currentPhoto) {
      photoSection.removeAttribute('role');
      photoSection.removeAttribute('aria-labelledby');
      const addBtn = photoButton('Add Photo', 'add-photo-btn');
      addBtn.onclick = takePhoto;
      photoSection.appendChild(addBtn);
      return;
    }

    photoSection.setAttribute('role', 'group');
    photoSection.setAttribute('aria-labelledby', 'photo-section-label');
    const label = document.createElement('span');
    label.id = 'photo-section-label';
    label.className = 'field-label';
    label.textContent = 'Site Photo';
    const info = document.createElement('p');
    info.className = 'readonly-value';
    info.textContent = currentPhoto.name;

    const retakeBtn = photoButton('Retake Photo', 'retake-photo-btn');
    retakeBtn.onclick = takePhoto;
    const removeBtn = photoButton('Remove');
    removeBtn.onclick = () => {
      currentPhoto = null;
      draftPhoto = null;
      renderPhotoSection();
    };
    const btnRow = document.createElement('div');
    btnRow.className = 'photo-btn-row';
    btnRow.append(retakeBtn, removeBtn);

    photoSection.append(label, info, btnRow);
  }

  renderPhotoSection();
  metaContainer.after(photoSection);

  const guarded = guardFormState({
    root: document.querySelector('[data-view="sample-entry"]'),
    read: readEntryState,
    baseline,
    title: existing ? 'Discard your changes?' : 'Discard this sample?',
    message: existing ? 'Your changes to this sample will be lost.' : 'Your entries will be lost.',
  });

  document.getElementById('cancel-sample-btn').onclick = async () => {
    if (!(await confirmLeave())) return;
    stopFormGpsUpdates();
    navigate(`#/project/${projectId}`);
  };

  const saveBtn = form.querySelector('button[type="submit"]');
  saveBtn.disabled = false;
  enterMovesToNextField(form);

  form.onsubmit = (e) => {
    e.preventDefault();
    return submitOnce(saveBtn, async () => {
      const values = readSampleForm(metaContainer, fields, datetimeInput);
      if (!values) return false;

      const payload = {
        sampleId,
        scannedAt: values.scannedAt,
        latitude: position ? position.latitude : null,
        longitude: position ? position.longitude : null,
        gpsAccuracy: position ? position.accuracy : null,
        metadata: values.metadata,
        photoFilename: currentPhoto ? currentPhoto.name : null,
      };
      // The offset is stored for a new time only: an update that keeps the
      // sampling time keeps the offset it was saved with.
      if (!existing || values.scannedAt !== initialDatetime) {
        payload.scannedAtOffset = utcOffsetAt(values.scannedAt);
      }

      if (existingId) {
        // This form never loads the existing photo, so "no photo" here means
        // "no new photo": keep whatever filename the sample already has.
        if (!currentPhoto) delete payload.photoFilename;
        // Without Retake GPS, or without a fix after it, the stored
        // coordinates stay.
        if (!useLiveGps || !position) {
          delete payload.latitude;
          delete payload.longitude;
          delete payload.gpsAccuracy;
        }
      }

      let savedId = existingId;
      try {
        if (existingId) await updateSample(existingId, payload);
        else {
          savedId = (await createSample(projectId, payload)).id;
          noteSampleSaved();
        }
      } catch (err) {
        showToast('Sample not saved. Check the free storage on this device, then tap Save Sample again.', 'error');
        console.error('Sample save error:', err);
        return false;
      }
      stopFormGpsUpdates();
      guarded.saved();
      draftPhoto = null;

      // The sample is stored; only now is the user asked about the photo.
      const photoSaved = currentPhoto ? await askToSavePhoto(currentPhoto) : true;
      if (!photoSaved) await forgetUnsavedPhoto(savedId, existing?.photoFilename ?? null);

      vibrate(50);
      if (!photoSaved) {
        showToast('Sample saved. The photo was not saved to this phone: open the sample and take it again.', 'warning');
      } else {
        showToast(currentPhoto ? 'Sample and photo saved' : 'Sample saved');
      }
      navigate(`#/project/${projectId}`);
      return true;
    });
  };
}
