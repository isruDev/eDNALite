// tests/views/sample-entry.test.js
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../js/db.js', () => ({
  getProject: vi.fn(),
  parseProject: vi.fn(),
  getSampleBySampleId: vi.fn(),
  getSample: vi.fn(),
  createSample: vi.fn(),
  updateSample: vi.fn(),
}));

vi.mock('../../js/ui.js', () => ({
  $: vi.fn((sel) => document.querySelector(sel)),
  $$: vi.fn((sel) => Array.from(document.querySelectorAll(sel))),
  showView: vi.fn(),
  showToast: vi.fn(),
  confirmDialog: vi.fn(),
  vibrate: vi.fn(),
  clearElement: vi.fn((el) => { el.innerHTML = ''; }),
  createElement: vi.fn((tag, attrs, text) => {
    const el = document.createElement(tag);
    if (attrs) Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    if (text != null) el.textContent = text;
    return el;
  }),
  formatDate: vi.fn((d) => d),
}));

vi.mock('../../js/app.js', () => ({
  navigate: vi.fn(),
}));

vi.mock('../../js/scanner.js', () => ({
  startScanner: vi.fn(),
  stopScanner: vi.fn(),
}));

vi.mock('../../js/gps.js', () => ({
  getCurrentPosition: vi.fn(),
  getGpsStatus: vi.fn(),
  onGpsChange: vi.fn(),
  restartGpsWatch: vi.fn(),
  GPS_LOCK_THRESHOLD_M: 15,
}));

vi.mock('../../js/views/backup-banner.js', () => ({
  noteSampleSaved: vi.fn(),
}));

vi.mock('../../js/photo.js', () => ({
  capturePhoto: vi.fn(),
  downloadPhoto: vi.fn(),
  sharePhoto: vi.fn(),
}));

import { getProject, parseProject, getSampleBySampleId, getSample, createSample, updateSample } from '../../js/db.js';
import { showView, showToast, confirmDialog, vibrate } from '../../js/ui.js';
import { navigate } from '../../js/app.js';
import { noteSampleSaved } from '../../js/views/backup-banner.js';
import { startScanner, stopScanner } from '../../js/scanner.js';
import { getCurrentPosition, getGpsStatus, onGpsChange, restartGpsWatch } from '../../js/gps.js';

/** @type {((status: object) => void)|null} Last GPS listener registered by the form. */
let gpsListener = null;
const gpsUnsubscribe = vi.fn();
import { capturePhoto, downloadPhoto, sharePhoto } from '../../js/photo.js';

/**
 * Waits for the photo dialog and taps one of its buttons.
 *
 * @param {string} label - 'Save to phone', 'Send / share', or 'Not now'.
 * @returns {Promise<void>} Resolves after the tap.
 */
async function tapPhotoChoice(label) {
  let button;
  await vi.waitFor(() => {
    button = [...document.querySelectorAll('.modal-dialog button')].find((b) => b.textContent === label);
    expect(button).toBeDefined();
  });
  button.click();
}
import { renderSampleEntry, renderEntryForm } from '../../js/views/sample-entry.js';
import { releaseForm, readFormDraft } from '../../js/views/unsaved-guard.js';
import { hasUnsavedInput } from '../../js/unsaved-input.js';
import { saveDraft } from '../../js/form-draft.js';

const MOCK_PROJECT = {
  id: 'proj-1',
  content: 'River Study\nSite\nCollector\nWeather',
};
const MOCK_PARSED = { title: 'River Study', fields: [{ name: 'Site', type: 'text' }, { name: 'Collector', type: 'text' }, { name: 'Weather', type: 'text' }] };

/**
 * Submits the manual sample ID form the way a tap on Submit or the keyboard
 * Go key does.
 *
 * @returns {void}
 */
function submitManualId() {
  document.getElementById('manual-sample-id').form
    .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

function buildDOM() {
  document.body.innerHTML = `
    <div data-view="sample-entry" class="view">
      <header>
        <button class="btn-back">Back</button>
        <h1>Scan Sample</h1>
      </header>
      <div id="scanner-container">
        <div id="qr-reader"></div>
        <button class="btn-secondary" id="manual-entry-btn">Enter ID Manually</button>
      </div>
      <form id="sample-form" style="display:none">
        <div class="form-field" role="group" aria-labelledby="sample-id-label">
          <span class="field-label" id="sample-id-label">Sample ID</span>
          <p id="display-sample-id" class="readonly-value"></p>
        </div>
        <div class="form-field">
          <div class="field-label-row">
            <label for="sample-datetime">Date / Time</label>
            <button type="button" class="btn-inline" id="retake-time-btn">Retake Time</button>
          </div>
          <input type="datetime-local" id="sample-datetime">
        </div>
        <div class="form-field" id="gps-display">
          <div class="field-label-row">
            <span class="field-label">GPS Location</span>
            <button type="button" class="btn-inline" id="retake-gps-btn">Retake GPS</button>
          </div>
          <p id="gps-value"></p>
        </div>
        <div id="metadata-fields"></div>
        <div class="form-actions">
          <button type="button" class="btn-secondary" id="cancel-sample-btn">Cancel</button>
          <button type="submit" class="btn-primary">Save Sample</button>
        </div>
      </form>
    </div>
  `;
}

beforeEach(() => {
  buildDOM();
  vi.clearAllMocks();
  localStorage.clear();
  releaseForm();
  getProject.mockResolvedValue(MOCK_PROJECT);
  parseProject.mockReturnValue(MOCK_PARSED);
  getSampleBySampleId.mockResolvedValue(null);
  getSample.mockResolvedValue(undefined);
  createSample.mockResolvedValue({ id: 'new-s1' });
  startScanner.mockResolvedValue({ getState: () => 2 });
  stopScanner.mockResolvedValue(undefined);
  getCurrentPosition.mockResolvedValue({ latitude: 47.6, longitude: -122.3, accuracy: 8 });
  getGpsStatus.mockReturnValue({ latitude: null, longitude: null, accuracy: null, state: 'error' });
  capturePhoto.mockResolvedValue(null);
  downloadPhoto.mockResolvedValue('downloaded');
  sharePhoto.mockResolvedValue('shared');
  gpsListener = null;
  onGpsChange.mockImplementation((cb) => { gpsListener = cb; return gpsUnsubscribe; });
});

describe('renderSampleEntry', () => {
  it('redirects to home with toast when project not found', async () => {
    getProject.mockResolvedValue(undefined);
    await renderSampleEntry('nonexistent-id');
    expect(navigate).toHaveBeenCalledWith('#/');
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('not found'), 'error');
  });

  it('starts the scanner on render', async () => {
    await renderSampleEntry('proj-1');
    expect(startScanner).toHaveBeenCalledWith('qr-reader', expect.any(Function), expect.any(Function));
  });

  it('shows the manual entry button', async () => {
    await renderSampleEntry('proj-1');
    expect(document.getElementById('manual-entry-btn')).not.toBeNull();
  });

  it('manual entry works while the scanner is still starting', async () => {
    startScanner.mockReturnValue(new Promise(() => {}));
    renderSampleEntry('proj-1');
    await new Promise((r) => setTimeout(r, 0));

    document.getElementById('manual-entry-btn').click();

    expect(document.getElementById('manual-sample-id')).not.toBeNull();
  });

  it('a scanner error arriving after manual entry was chosen does not remove the manual input', async () => {
    let finishStart;
    startScanner.mockImplementation((id, onSuccess, onError) => new Promise((resolve) => {
      finishStart = () => { onError('Camera unavailable. Use manual entry instead.'); resolve({ getState: () => 1 }); };
    }));
    const rendering = renderSampleEntry('proj-1');
    await new Promise((r) => setTimeout(r, 0));

    document.getElementById('manual-entry-btn').click();
    finishStart();
    await rendering;

    expect(document.getElementById('manual-sample-id')).not.toBeNull();
  });

  it('stops a scanner that finishes starting after manual entry was chosen', async () => {
    let finishStart;
    const instance = { getState: () => 2 };
    startScanner.mockImplementation(() => new Promise((resolve) => { finishStart = () => resolve(instance); }));
    const rendering = renderSampleEntry('proj-1');
    await new Promise((r) => setTimeout(r, 0));

    document.getElementById('manual-entry-btn').click();
    finishStart();
    await rendering;

    expect(stopScanner).toHaveBeenCalledWith(instance);
  });

  it('keeps the typed ID when a camera that was still starting is stopped', async () => {
    // The scanner library empties its element (#qr-reader) when it is stopped.
    stopScanner.mockImplementation(async () => { document.getElementById('qr-reader').innerHTML = ''; });
    let finishStart;
    startScanner.mockImplementation(() => new Promise((resolve) => { finishStart = () => resolve({}); }));
    const rendering = renderSampleEntry('proj-1');
    await new Promise((r) => setTimeout(r, 0));

    document.getElementById('manual-entry-btn').click();
    document.getElementById('manual-sample-id').value = 'S-300';
    finishStart();
    await rendering;

    expect(document.getElementById('manual-sample-id')?.value).toBe('S-300');
  });

  it('manual entry replaces the viewfinder and the Enter ID Manually button, and focuses the input', async () => {
    await renderSampleEntry('proj-1');
    document.getElementById('manual-entry-btn').click();

    expect(document.getElementById('qr-reader').hidden).toBe(true);
    expect(document.getElementById('manual-entry-btn').hidden).toBe(true);
    expect(document.activeElement).toBe(document.getElementById('manual-sample-id'));
  });

  it('a new visit shows the viewfinder again, without the earlier manual form', async () => {
    await renderSampleEntry('proj-1');
    document.getElementById('manual-entry-btn').click();

    await renderSampleEntry('proj-1');

    expect(document.getElementById('manual-sample-id')).toBeNull();
    expect(document.getElementById('qr-reader').hidden).toBe(false);
    expect(document.getElementById('manual-entry-btn').hidden).toBe(false);
  });

  it('names the manual sample ID input for screen readers', async () => {
    await renderSampleEntry('proj-1');
    document.getElementById('manual-entry-btn').click();
    expect(document.getElementById('manual-sample-id').getAttribute('aria-label')).toBe('Sample ID');
  });

  it('a typed sample ID is trimmed and opens the photo prompt', async () => {
    await renderSampleEntry('proj-1');
    document.getElementById('manual-entry-btn').click();
    document.getElementById('manual-sample-id').value = '  S-200  ';
    submitManualId();
    await new Promise((r) => setTimeout(r, 0));

    expect(document.getElementById('photo-prompt')).not.toBeNull();
    expect(document.getElementById('scanner-container').style.display).toBe('none');
  });

  it('a blank sample ID is not accepted', async () => {
    await renderSampleEntry('proj-1');
    document.getElementById('manual-entry-btn').click();
    document.getElementById('manual-sample-id').value = '   ';
    submitManualId();
    await new Promise((r) => setTimeout(r, 0));

    expect(document.getElementById('photo-prompt')).toBeNull();
    expect(document.getElementById('manual-sample-id')).not.toBeNull();
  });

  it('the keyboard Go key submits the typed sample ID', async () => {
    await renderSampleEntry('proj-1');
    document.getElementById('manual-entry-btn').click();
    const input = document.getElementById('manual-sample-id');

    expect(input.form).not.toBeNull();
    expect(input.form.querySelector('button[type="submit"]')).not.toBeNull();
    expect(input.getAttribute('enterkeyhint')).toBe('go');
  });

  it('the sample ID input does not autocorrect, autocapitalize, or autofill', async () => {
    await renderSampleEntry('proj-1');
    document.getElementById('manual-entry-btn').click();
    const input = document.getElementById('manual-sample-id');

    expect(input.getAttribute('autocorrect')).toBe('off');
    expect(input.getAttribute('autocapitalize')).toBe('off');
    expect(input.getAttribute('autocomplete')).toBe('off');
    expect(input.getAttribute('spellcheck')).toBe('false');
  });

  it('tapping Submit twice shows one photo prompt', async () => {
    await renderSampleEntry('proj-1');
    document.getElementById('manual-entry-btn').click();
    document.getElementById('manual-sample-id').value = 'S-200';
    const form = document.getElementById('manual-sample-id').form;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));

    expect(document.querySelectorAll('.photo-prompt')).toHaveLength(1);
  });

  it('a code decoded on several camera frames shows one photo prompt', async () => {
    await renderSampleEntry('proj-1');
    const onSuccess = startScanner.mock.calls[0][1];
    onSuccess('S-100');
    onSuccess('S-100');
    onSuccess('S-100');
    await new Promise((r) => setTimeout(r, 0));

    expect(document.querySelectorAll('.photo-prompt')).toHaveLength(1);
  });
});

describe('leaving the scan view without the Back button', () => {
  /**
   * Simulates the system back button or back gesture: the hash changes and no
   * handler of this view runs.
   *
   * @returns {Promise<void>} Resolves after pending cleanup has run.
   */
  async function systemBack() {
    window.dispatchEvent(new Event('hashchange'));
    await new Promise((r) => setTimeout(r, 0));
  }

  it('stops the camera', async () => {
    const instance = { getState: () => 2 };
    startScanner.mockResolvedValue(instance);
    await renderSampleEntry('proj-1');

    await systemBack();

    expect(stopScanner).toHaveBeenCalledWith(instance);
  });

  it('stops a camera that is still starting', async () => {
    let finishStart;
    const instance = { getState: () => 2 };
    startScanner.mockImplementation(() => new Promise((resolve) => { finishStart = () => resolve(instance); }));
    const rendering = renderSampleEntry('proj-1');
    await new Promise((r) => setTimeout(r, 0));

    await systemBack();
    finishStart();
    await rendering;

    expect(stopScanner).toHaveBeenCalledWith(instance);
  });

  it('removes the photo prompt', async () => {
    await renderSampleEntry('proj-1');
    await startScanner.mock.calls[0][1]('S-100');
    await new Promise((r) => setTimeout(r, 0));
    expect(document.getElementById('photo-prompt')).not.toBeNull();

    await systemBack();

    expect(document.getElementById('photo-prompt')).toBeNull();
  });

  it('stops the form listening to GPS', async () => {
    await renderSampleEntry('proj-1');
    await startScanner.mock.calls[0][1]('S-100');
    await new Promise((r) => setTimeout(r, 0));
    document.getElementById('skip-photo-btn').click();
    await new Promise((r) => setTimeout(r, 0));
    expect(onGpsChange).toHaveBeenCalledTimes(1);

    await systemBack();

    expect(gpsUnsubscribe).toHaveBeenCalledTimes(1);
  });

  it('cleans up once: a later route change does not stop the camera again', async () => {
    await renderSampleEntry('proj-1');
    await systemBack();
    stopScanner.mockClear();

    await systemBack();

    expect(stopScanner).not.toHaveBeenCalled();
  });
});

describe('photo prompt after scan', () => {
  it('shows photo prompt after handleSampleId is called', async () => {
    await renderSampleEntry('proj-1');
    const onSuccess = startScanner.mock.calls[0][1];
    await onSuccess('S-100');
    await new Promise((r) => setTimeout(r, 0));

    const prompt = document.getElementById('photo-prompt');
    expect(prompt).not.toBeNull();
    expect(prompt.textContent).toContain('photo');
  });

  it('removes the photo prompt when Back is pressed', async () => {
    await renderSampleEntry('proj-1');
    await startScanner.mock.calls[0][1]('S-100');
    expect(document.getElementById('photo-prompt')).not.toBeNull();

    document.querySelector('[data-view="sample-entry"] .btn-back').click();
    await new Promise((r) => setTimeout(r, 0));

    expect(document.getElementById('photo-prompt')).toBeNull();
    expect(navigate).toHaveBeenCalledWith('#/project/proj-1');
  });

  it('does not show a photo prompt left by an earlier visit', async () => {
    await renderSampleEntry('proj-1');
    await startScanner.mock.calls[0][1]('S-100');
    expect(document.getElementById('photo-prompt')).not.toBeNull();

    // Leaving by any route other than the Back button (for example the
    // browser's back gesture) runs no handler of this view.
    await renderSampleEntry('proj-1');

    expect(document.getElementById('photo-prompt')).toBeNull();
    expect(document.getElementById('scanner-container').style.display).toBe('');
  });

  it('labels the skip button "Not Now"', async () => {
    await renderSampleEntry('proj-1');
    const onSuccess = startScanner.mock.calls[0][1];
    await onSuccess('S-100');
    await new Promise((r) => setTimeout(r, 0));

    expect(document.getElementById('skip-photo-btn').textContent).toBe('Not Now');
  });

  it('skip button proceeds to entry form without photo', async () => {
    await renderSampleEntry('proj-1');
    const onSuccess = startScanner.mock.calls[0][1];
    await onSuccess('S-100');
    await new Promise((r) => setTimeout(r, 0));

    document.getElementById('skip-photo-btn').click();
    await new Promise((r) => setTimeout(r, 0));

    expect(document.getElementById('photo-prompt')).toBeNull();
    expect(document.getElementById('sample-form').style.display).not.toBe('none');
  });

  it('take photo button calls capturePhoto and shows filename in form', async () => {
    const mockFile = new File(['data'], 'River_Study_S-100.jpg', { type: 'image/jpeg' });
    capturePhoto.mockResolvedValue(mockFile);

    await renderSampleEntry('proj-1');
    const onSuccess = startScanner.mock.calls[0][1];
    await onSuccess('S-100');
    await new Promise((r) => setTimeout(r, 0));

    document.getElementById('take-photo-btn').click();
    await new Promise((r) => setTimeout(r, 0));

    expect(capturePhoto).toHaveBeenCalledWith('River Study', 'S-100');
    const photoSection = document.getElementById('photo-section');
    expect(photoSection.textContent).toContain('River_Study_S-100.jpg');
  });

  it('shows Add Photo button in form when photo was skipped', async () => {
    await renderSampleEntry('proj-1');
    const onSuccess = startScanner.mock.calls[0][1];
    await onSuccess('S-100');
    await new Promise((r) => setTimeout(r, 0));

    document.getElementById('skip-photo-btn').click();
    await new Promise((r) => setTimeout(r, 0));

    expect(document.getElementById('add-photo-btn')).not.toBeNull();
  });

  it('after Save Sample, asks how to save the photo; Save to phone downloads it', async () => {
    const mockFile = new File(['data'], 'River_Study_S-100.jpg', { type: 'image/jpeg' });
    capturePhoto.mockResolvedValue(mockFile);

    await renderSampleEntry('proj-1');
    const onSuccess = startScanner.mock.calls[0][1];
    await onSuccess('S-100');
    await new Promise((r) => setTimeout(r, 0));

    document.getElementById('take-photo-btn').click();
    await new Promise((r) => setTimeout(r, 0));

    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await tapPhotoChoice('Save to phone');
    // A download gives no sign that it saved: the user confirms it (#44).
    await tapPhotoChoice('Yes, it saved');
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('#/project/proj-1'));

    expect(downloadPhoto).toHaveBeenCalledWith(mockFile);
    expect(createSample).toHaveBeenCalledWith(
      'proj-1',
      expect.objectContaining({ photoFilename: 'River_Study_S-100.jpg' })
    );
  });
});

describe('renderEntryForm', () => {
  it('displays sample ID as read-only', async () => {
    getCurrentPosition.mockResolvedValue(null);
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }, { key: 'Collector', label: 'Collector', type: 'text', status: 'optional' }], 'S-100');
    expect(document.getElementById('display-sample-id').textContent).toBe('S-100');
  });

  it('pre-populates datetime to approximately now', async () => {
    getCurrentPosition.mockResolvedValue(null);
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }, { key: 'Collector', label: 'Collector', type: 'text', status: 'optional' }], 'S-100');
    const dtInput = document.getElementById('sample-datetime');
    expect(dtInput.value).not.toBe('');
  });

  it('renders an input for each metadata field', async () => {
    getCurrentPosition.mockResolvedValue(null);
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }, { key: 'Collector', label: 'Collector', type: 'text', status: 'optional' }, { key: 'Weather', label: 'Weather', type: 'text', status: 'optional' }], 'S-100');
    const inputs = document.querySelectorAll('#metadata-fields input');
    expect(inputs).toHaveLength(3);
  });

  it('shows GPS coordinates when location is available', async () => {
    getCurrentPosition.mockResolvedValue({ latitude: 47.6, longitude: -122.3, accuracy: 8 });
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-100');
    const gpsText = document.getElementById('gps-value').textContent;
    expect(gpsText).toContain('47.6');
    expect(gpsText).toContain('-122.3');
  });

  it('shows warning text when GPS is unavailable', async () => {
    getCurrentPosition.mockResolvedValue(null);
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-100');
    const gpsText = document.getElementById('gps-value').textContent.toLowerCase();
    expect(gpsText).toContain('unavailable');
  });

  it('says GPS is still being acquired while the first fix is pending', async () => {
    getCurrentPosition.mockResolvedValue(null);
    getGpsStatus.mockReturnValue({ latitude: null, longitude: null, accuracy: null, state: 'waiting' });
    await renderEntryForm('proj-1', [], 'S-100');
    expect(document.getElementById('gps-value').textContent).toBe('Acquiring GPS...');
  });

  it('stays on the form and says what to do when the sample cannot be stored', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    createSample.mockRejectedValue(new Error('QuotaExceededError'));
    await renderEntryForm('proj-1', [], 'S-100');
    gpsUnsubscribe.mockClear();

    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));

    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Sample not saved'), 'error');
    expect(navigate).not.toHaveBeenCalled();
    expect(gpsUnsubscribe).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('stores the sample before asking about the photo', async () => {
    const photo = new File(['data'], 'River_Study_S-100.jpg', { type: 'image/jpeg' });
    await renderEntryForm('proj-1', [], 'S-100', undefined, photo, 'River Study');

    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await vi.waitFor(() => expect(document.getElementById('choice-dialog-title')?.textContent).toBe('Save the photo'));

    expect(createSample).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('a closed share sheet is not a save: the choice stays, and a save then says both are saved', async () => {
    sharePhoto.mockResolvedValueOnce('dismissed');
    const photo = new File(['data'], 'River_Study_S-100.jpg', { type: 'image/jpeg' });
    await renderEntryForm('proj-1', [], 'S-100', undefined, photo, 'River Study');

    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await tapPhotoChoice('Send / share');
    await vi.waitFor(() => expect(document.getElementById('choice-dialog-title')?.textContent).toBe('Photo not saved yet'));
    expect(navigate).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();

    await tapPhotoChoice('Save to phone');
    await tapPhotoChoice('Yes, it saved');
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('#/project/proj-1'));
    expect(showToast).toHaveBeenCalledWith('Sample and photo saved');
    expect(updateSample).not.toHaveBeenCalled();
  });

  it('Not now: warns that the photo was not saved, never says only "Sample saved", and drops the photo name', async () => {
    const photo = new File(['data'], 'River_Study_S-100.jpg', { type: 'image/jpeg' });
    await renderEntryForm('proj-1', [], 'S-100', undefined, photo, 'River Study');

    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await tapPhotoChoice('Not now');
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('#/project/proj-1'));

    expect(createSample).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('photo was not saved'), 'warning');
    expect(showToast).not.toHaveBeenCalledWith('Sample saved');
    expect(updateSample).toHaveBeenCalledWith('new-s1', { photoFilename: null });
  });

  it('a failed download offers the choice again; Not now on an update puts the old photo name back', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    getSample.mockResolvedValue({ id: 'existing-s1', sampleId: 'S-100', photoFilename: 'old.jpg', metadata: {} });
    getCurrentPosition.mockResolvedValue(null);
    updateSample.mockResolvedValue(undefined);
    downloadPhoto.mockRejectedValueOnce(new Error('no space'));
    const photo = new File(['data'], 'River_Study_S-100.jpg', { type: 'image/jpeg' });
    await renderEntryForm('proj-1', [], 'S-100', 'existing-s1', photo, 'River Study');

    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await tapPhotoChoice('Save to phone');
    await vi.waitFor(() => expect(document.getElementById('choice-dialog-title')?.textContent).toBe('Photo not saved yet'));
    await tapPhotoChoice('Not now');
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('#/project/proj-1'));

    expect(updateSample.mock.calls[0]).toEqual(['existing-s1', expect.objectContaining({ photoFilename: 'River_Study_S-100.jpg' })]);
    expect(updateSample.mock.calls[1]).toEqual(['existing-s1', { photoFilename: 'old.jpg' }]);
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('photo was not saved'), 'warning');
    consoleError.mockRestore();
  });

  it('saves a new sample on form submit', async () => {
    getCurrentPosition.mockResolvedValue({ latitude: 47.6, longitude: -122.3, accuracy: 8 });
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }, { key: 'Collector', label: 'Collector', type: 'text', status: 'optional' }], 'S-100');

    document.querySelectorAll('#metadata-fields input')[0].value = 'River A';
    document.querySelectorAll('#metadata-fields input')[1].value = 'Jane';

    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));

    expect(createSample).toHaveBeenCalledWith(
      'proj-1',
      expect.objectContaining({
        sampleId: 'S-100',
        latitude: 47.6,
        longitude: -122.3,
        gpsAccuracy: 8,
        metadata: { Site: 'River A', Collector: 'Jane' },
      })
    );
    expect(showToast).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('#/project/proj-1');
  });

  it('counts a new sample for the backup reminder once it is stored', async () => {
    getCurrentPosition.mockResolvedValue(null);
    await renderEntryForm('proj-1', [], 'S-100');
    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await vi.waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(noteSampleSaved).toHaveBeenCalledOnce();
  });

  it('does not count an edit or a failed save for the backup reminder', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    getCurrentPosition.mockResolvedValue(null);
    updateSample.mockResolvedValue(undefined);
    await renderEntryForm('proj-1', [], 'S-100', 'existing-s1');
    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await vi.waitFor(() => expect(navigate).toHaveBeenCalled());
    createSample.mockRejectedValue(new Error('QuotaExceededError'));
    await renderEntryForm('proj-1', [], 'S-101');
    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await vi.waitFor(() => expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Sample not saved'), 'error'));
    expect(noteSampleSaved).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('calls updateSample when existingId is provided', async () => {
    getCurrentPosition.mockResolvedValue(null);
    updateSample.mockResolvedValue(undefined);
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-100', 'existing-s1');

    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));

    expect(updateSample).toHaveBeenCalledWith('existing-s1', expect.objectContaining({ sampleId: 'S-100' }));
  });

  it('updating an existing sample without a new photo leaves its saved photo alone', async () => {
    getCurrentPosition.mockReturnValue(null);
    updateSample.mockResolvedValue(undefined);
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-100', 'existing-s1');

    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));

    expect(updateSample.mock.calls[0][1]).not.toHaveProperty('photoFilename');
  });

  it('updating an existing sample with a new photo saves the new filename', async () => {
    getCurrentPosition.mockReturnValue(null);
    updateSample.mockResolvedValue(undefined);
    const file = new File(['d'], 'new.jpg', { type: 'image/jpeg' });
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-100', 'existing-s1', file);

    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));

    expect(updateSample).toHaveBeenCalledWith('existing-s1', expect.objectContaining({ photoFilename: 'new.jpg' }));
  });

  it('blocks saving while a required field or QA/QC box is empty, and says which', async () => {
    getCurrentPosition.mockReturnValue(null);
    await renderEntryForm('proj-1', [
      { key: 'samplers', label: 'Sampler(s)', type: 'text', status: 'required' },
      { key: 'qaqc_gloves_used', label: 'QA/QC: Sterile Gloves Worn?', type: 'checkbox', status: 'qaqc' },
    ], 'S-100');

    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));

    expect(createSample).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Sampler(s)'), 'error');
    expect(document.querySelectorAll('.field-missing')).toHaveLength(2);
  });

  it('saves once required fields and QA/QC boxes are filled', async () => {
    getCurrentPosition.mockReturnValue(null);
    await renderEntryForm('proj-1', [
      { key: 'samplers', label: 'Sampler(s)', type: 'text', status: 'required' },
      { key: 'qaqc_gloves_used', label: 'QA/QC: Sterile Gloves Worn?', type: 'checkbox', status: 'qaqc' },
    ], 'S-100');
    document.querySelector('[data-field="samplers"]').value = 'LS';
    document.querySelector('[data-field="qaqc_gloves_used"]').checked = true;

    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));

    expect(createSample).toHaveBeenCalledWith('proj-1', expect.objectContaining({
      metadata: { samplers: 'LS', qaqc_gloves_used: 'true' },
    }));
  });

  it('keeps listening to GPS when a save is blocked', async () => {
    getCurrentPosition.mockReturnValue(null);
    await renderEntryForm('proj-1', [{ key: 'samplers', label: 'Sampler(s)', type: 'text', status: 'required' }], 'S-100');
    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(gpsUnsubscribe).not.toHaveBeenCalled();
  });

  it('shows duplicate warning when sampleId already exists', async () => {
    getSampleBySampleId.mockResolvedValue({ id: 'dup-s1', sampleId: 'S-DUP' });
    confirmDialog.mockResolvedValue(false);
    getCurrentPosition.mockResolvedValue(null);

    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-DUP');

    expect(confirmDialog).toHaveBeenCalled();
  });

  it('an accepted update shows the stored values, so untouched fields are saved unchanged', async () => {
    getSampleBySampleId.mockResolvedValue({
      id: 'dup-s1', sampleId: 'S-DUP', metadata: { Site: 'North Bank', Collector: 'Jane', Blank: 'true' },
    });
    confirmDialog.mockResolvedValue(true);
    getCurrentPosition.mockResolvedValue(null);
    updateSample.mockResolvedValue(undefined);
    await renderEntryForm('proj-1', [
      { key: 'Site', label: 'Site', type: 'text', status: 'optional' },
      { key: 'Collector', label: 'Collector', type: 'text', status: 'optional' },
      { key: 'Blank', label: 'Blank', type: 'checkbox', status: 'optional' },
    ], 'S-DUP');

    expect(document.querySelector('[data-field="Site"]').value).toBe('North Bank');
    expect(document.querySelector('[data-field="Blank"]').checked).toBe(true);
    document.querySelector('[data-field="Collector"]').value = '';

    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));

    expect(updateSample).toHaveBeenCalledWith('dup-s1', expect.objectContaining({
      metadata: { Site: 'North Bank', Collector: '', Blank: 'true' },
    }));
  });

  it('an update given an existing id shows the values stored for that sample', async () => {
    getSample.mockResolvedValue({ id: 'existing-s1', sampleId: 'S-100', metadata: { Site: 'North Bank' } });
    getCurrentPosition.mockResolvedValue(null);
    updateSample.mockResolvedValue(undefined);
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-100', 'existing-s1');

    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));

    expect(getSample).toHaveBeenCalledWith('existing-s1');
    expect(updateSample).toHaveBeenCalledWith('existing-s1', expect.objectContaining({ metadata: { Site: 'North Bank' } }));
  });

  it('an update keeps the stored sampling date and time; Retake Time sets now', async () => {
    getSample.mockResolvedValue({ id: 'existing-s1', sampleId: 'S-100', scannedAt: '2026-06-01T09:15', metadata: {} });
    getCurrentPosition.mockResolvedValue(null);
    updateSample.mockResolvedValue(undefined);
    await renderEntryForm('proj-1', [], 'S-100', 'existing-s1');

    const dtInput = document.getElementById('sample-datetime');
    expect(dtInput.value).toBe('2026-06-01T09:15');
    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(updateSample).toHaveBeenCalledWith('existing-s1', expect.objectContaining({ scannedAt: '2026-06-01T09:15' }));

    document.getElementById('retake-time-btn').click();
    expect(dtInput.value).not.toBe('2026-06-01T09:15');
  });

  it('a new sample stores the UTC offset of its sampling time', async () => {
    await renderEntryForm('proj-1', [], 'S-100');
    document.getElementById('sample-datetime').value = '2026-06-12T09:14';
    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await vi.waitFor(() => expect(createSample).toHaveBeenCalled());
    // vitest runs with TZ=America/Toronto.
    expect(createSample.mock.calls[0][1]).toMatchObject({ scannedAt: '2026-06-12T09:14', scannedAtOffset: '-04:00' });
  });

  it('an update keeps the stored offset unless the sampling time changes', async () => {
    getSample.mockResolvedValue({ id: 'existing-s1', sampleId: 'S-100', scannedAt: '2026-06-01T09:15', scannedAtOffset: '+02:00', metadata: {} });
    getCurrentPosition.mockResolvedValue(null);
    updateSample.mockResolvedValue(undefined);
    await renderEntryForm('proj-1', [], 'S-100', 'existing-s1');
    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await vi.waitFor(() => expect(updateSample).toHaveBeenCalledTimes(1));
    expect(updateSample.mock.calls[0][1]).not.toHaveProperty('scannedAtOffset');

    await renderEntryForm('proj-1', [], 'S-100', 'existing-s1');
    document.getElementById('sample-datetime').value = '2026-01-15T09:30';
    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await vi.waitFor(() => expect(updateSample).toHaveBeenCalledTimes(2));
    expect(updateSample.mock.calls[1][1]).toMatchObject({ scannedAt: '2026-01-15T09:30', scannedAtOffset: '-05:00' });
  });

  it('an update without a GPS fix leaves the stored coordinates alone', async () => {
    getSampleBySampleId.mockResolvedValue({
      id: 'dup-s1', sampleId: 'S-DUP', latitude: 44.5, longitude: -76.3, gpsAccuracy: 6, metadata: {},
    });
    confirmDialog.mockResolvedValue(true);
    getCurrentPosition.mockResolvedValue(null);
    updateSample.mockResolvedValue(undefined);
    await renderEntryForm('proj-1', [], 'S-DUP');

    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));

    const updates = updateSample.mock.calls[0][1];
    expect(updates).not.toHaveProperty('latitude');
    expect(updates).not.toHaveProperty('longitude');
    expect(updates).not.toHaveProperty('gpsAccuracy');
  });

  it('an update shows and keeps the stored coordinates while a new fix is live (rescan elsewhere)', async () => {
    getSampleBySampleId.mockResolvedValue({
      id: 'dup-s1', sampleId: 'S-DUP', latitude: 44.5, longitude: -76.3, gpsAccuracy: 6, metadata: {},
    });
    confirmDialog.mockResolvedValue(true);
    updateSample.mockResolvedValue(undefined);
    await renderEntryForm('proj-1', [], 'S-DUP');

    const gpsEl = document.getElementById('gps-value');
    expect(gpsEl.textContent).toContain('44.500000');
    gpsListener?.({ latitude: 45.4, longitude: -75.7, accuracy: 4, state: 'locked' });
    expect(gpsEl.textContent).toContain('44.500000');

    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await vi.waitFor(() => expect(updateSample).toHaveBeenCalled());

    const updates = updateSample.mock.calls[0][1];
    expect(updates).not.toHaveProperty('latitude');
    expect(updates).not.toHaveProperty('longitude');
    expect(updates).not.toHaveProperty('gpsAccuracy');
  });

  it('Retake GPS on an update saves the new fix', async () => {
    getSampleBySampleId.mockResolvedValue({
      id: 'dup-s1', sampleId: 'S-DUP', latitude: 44.5, longitude: -76.3, gpsAccuracy: 6, metadata: {},
    });
    confirmDialog.mockResolvedValue(true);
    updateSample.mockResolvedValue(undefined);
    restartGpsWatch.mockImplementation(() => {
      gpsListener({ latitude: null, longitude: null, accuracy: null, state: 'waiting' });
    });
    await renderEntryForm('proj-1', [], 'S-DUP');

    document.getElementById('retake-gps-btn').click();
    expect(restartGpsWatch).toHaveBeenCalledTimes(1);
    expect(document.getElementById('gps-value').textContent.toLowerCase()).toContain('acquiring');
    gpsListener({ latitude: 45.4, longitude: -75.7, accuracy: 4, state: 'locked' });
    expect(document.getElementById('gps-value').textContent).toContain('45.400000');

    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await vi.waitFor(() => expect(updateSample).toHaveBeenCalled());
    expect(updateSample.mock.calls[0][1]).toMatchObject({ latitude: 45.4, longitude: -75.7, gpsAccuracy: 4 });
  });

  it('an update of a sample saved without coordinates says so and keeps none until Retake GPS', async () => {
    getSample.mockResolvedValue({ id: 'existing-s1', sampleId: 'S-100', latitude: null, longitude: null, metadata: {} });
    updateSample.mockResolvedValue(undefined);
    await renderEntryForm('proj-1', [], 'S-100', 'existing-s1');

    const gpsEl = document.getElementById('gps-value');
    expect(gpsEl.textContent).toBe('No location recorded for this sample. Tap Retake GPS to add one.');
    expect(gpsEl.classList.contains('gps-warning')).toBe(true);

    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await vi.waitFor(() => expect(updateSample).toHaveBeenCalled());
    expect(updateSample.mock.calls[0][1]).not.toHaveProperty('latitude');
  });

  it('cancel button navigates to project dashboard', async () => {
    getCurrentPosition.mockResolvedValue(null);
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-100');
    document.getElementById('cancel-sample-btn').click();
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('#/project/proj-1'));
  });

  it('Retake Time resets the date/time to now', async () => {
    getCurrentPosition.mockReturnValue(null);
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-100');
    const dtInput = document.getElementById('sample-datetime');
    dtInput.value = '2020-01-01T00:00';

    document.getElementById('retake-time-btn').click();

    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    expect(dtInput.value.startsWith(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T`)).toBe(true);
  });

  it('updates GPS display and saved coordinates when a newer fix arrives', async () => {
    getCurrentPosition.mockReturnValue(null);
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-100');

    gpsListener({ latitude: 45.1, longitude: -75.2, accuracy: 6, state: 'locked' });
    expect(document.getElementById('gps-value').textContent).toContain('45.1');

    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(createSample).toHaveBeenCalledWith('proj-1', expect.objectContaining({
      latitude: 45.1, longitude: -75.2, gpsAccuracy: 6,
    }));
  });

  it('warns when GPS accuracy is worse than 15 m', async () => {
    getCurrentPosition.mockReturnValue(null);
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-100');

    gpsListener({ latitude: 45.1, longitude: -75.2, accuracy: 40, state: 'locking' });
    const gpsEl = document.getElementById('gps-value');
    expect(gpsEl.classList.contains('gps-warning')).toBe(true);
    expect(gpsEl.textContent.toLowerCase()).toContain('low accuracy');

    gpsListener({ latitude: 45.1, longitude: -75.2, accuracy: 9, state: 'locked' });
    expect(gpsEl.classList.contains('gps-warning')).toBe(false);
  });

  it('shows a stale fix as stale, not as a fresh accuracy', async () => {
    getCurrentPosition.mockReturnValue(null);
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-100');

    gpsListener({ latitude: 45.1, longitude: -75.2, accuracy: 5, state: 'locked', stale: true });
    const gpsEl = document.getElementById('gps-value');
    expect(gpsEl.classList.contains('gps-warning')).toBe(true);
    expect(gpsEl.textContent).toContain('45.100000');
    expect(gpsEl.textContent.toLowerCase()).toContain('not updated recently');

    gpsListener({ latitude: 45.1, longitude: -75.2, accuracy: 5, state: 'locked', stale: false });
    expect(gpsEl.classList.contains('gps-warning')).toBe(false);
    expect(gpsEl.textContent.toLowerCase()).not.toContain('not updated recently');
  });

  it('a stale status at form open shows the stale line', async () => {
    getCurrentPosition.mockReturnValue({ latitude: 45.1, longitude: -75.2, accuracy: 5 });
    getGpsStatus.mockReturnValue({ latitude: 45.1, longitude: -75.2, accuracy: 5, state: 'locked', stale: true });
    await renderEntryForm('proj-1', [], 'S-100');
    expect(document.getElementById('gps-value').textContent.toLowerCase()).toContain('not updated recently');
  });

  it('Retake GPS discards the current fix and restarts the GPS watch', async () => {
    getCurrentPosition.mockReturnValue({ latitude: 47.6, longitude: -122.3, accuracy: 30 });
    restartGpsWatch.mockImplementation(() => {
      gpsListener({ latitude: null, longitude: null, accuracy: null, state: 'waiting' });
    });
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-100');

    document.getElementById('retake-gps-btn').click();

    expect(restartGpsWatch).toHaveBeenCalledTimes(1);
    expect(document.getElementById('gps-value').textContent.toLowerCase()).toContain('acquiring');

    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(createSample).toHaveBeenCalledWith('proj-1', expect.objectContaining({ latitude: null }));
  });

  it('stops listening to GPS updates when the form is cancelled', async () => {
    getCurrentPosition.mockReturnValue(null);
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-100');
    gpsUnsubscribe.mockClear();
    document.getElementById('cancel-sample-btn').click();
    await vi.waitFor(() => expect(gpsUnsubscribe).toHaveBeenCalled());
  });

  it('stops listening to GPS updates after saving', async () => {
    getCurrentPosition.mockReturnValue(null);
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-100');
    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(gpsUnsubscribe).toHaveBeenCalled();
  });

  it('labels the photo retake button "Retake Photo"', async () => {
    getCurrentPosition.mockReturnValue(null);
    const file = new File(['d'], 'p.jpg', { type: 'image/jpeg' });
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-100', undefined, file);
    expect(document.getElementById('retake-photo-btn').textContent).toBe('Retake Photo');
  });

  it('does not leak duplicate #photo-section nodes when rendered multiple times', async () => {
    // The photo section is a sibling of #metadata-fields, so clearing the
    // fields does not remove it.
    getCurrentPosition.mockResolvedValue(null);
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-100');
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-101');
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-102');

    const photoSections = document.querySelectorAll('#photo-section');
    expect(photoSections).toHaveLength(1);

    const addPhotoButtons = document.querySelectorAll('#add-photo-btn');
    expect(addPhotoButtons).toHaveLength(1);
  });

  it('saves one sample when Save Sample is tapped twice', async () => {
    let finishSave;
    createSample.mockReturnValue(new Promise((resolve) => { finishSave = () => resolve({ id: 'new-s1' }); }));
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-100');
    const form = document.getElementById('sample-form');

    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(form.querySelector('button[type="submit"]').disabled).toBe(true);
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    finishSave();
    await new Promise((r) => setTimeout(r, 0));

    expect(createSample).toHaveBeenCalledTimes(1);
  });

  it('Save Sample works again after a failed save', async () => {
    createSample.mockRejectedValueOnce(new Error('QuotaExceededError'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-100');
    const form = document.getElementById('sample-form');

    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(form.querySelector('button[type="submit"]').disabled).toBe(false);
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));

    expect(createSample).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenCalledWith('#/project/proj-1');
  });

  it('blocks saving when the date and time were cleared', async () => {
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-100');
    document.getElementById('sample-datetime').value = '';

    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));

    expect(createSample).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('date and time'), 'error');
  });

  it('names the read-only photo filename for screen readers', async () => {
    const file = new File(['data'], 'River_Study_S-100.jpg', { type: 'image/jpeg' });
    await renderEntryForm('proj-1', [], 'S-100', undefined, file);
    const section = document.getElementById('photo-section');

    expect(section.querySelector('label')).toBeNull();
    expect(section.getAttribute('role')).toBe('group');
    expect(document.getElementById(section.getAttribute('aria-labelledby')).textContent).toBe('Site Photo');
  });

  it('the keyboard Enter key in a field does not save the sample', async () => {
    await renderEntryForm('proj-1', [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }], 'S-100');
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });

    document.getElementById('field-Site').dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
  });
});

describe('unsaved sample entries', () => {
  const SITE = [{ key: 'Site', label: 'Site', type: 'text', status: 'optional' }];

  /**
   * Types into the first metadata input the way the keyboard does.
   *
   * @param {string} value - New value.
   * @returns {void}
   */
  function typeSite(value) {
    const input = document.querySelector('#metadata-fields input');
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /**
   * Simulates a page reload: stores the draft, rebuilds the page, drops the guard.
   *
   * @returns {void}
   */
  function reloadPage() {
    window.dispatchEvent(new Event('pagehide'));
    releaseForm();
    buildDOM();
  }

  it('Cancel with typed entries asks first; Keep editing stays on the form', async () => {
    await renderEntryForm('proj-1', SITE, 'S-100');
    typeSite('River A');
    gpsUnsubscribe.mockClear();
    document.getElementById('cancel-sample-btn').click();
    await vi.waitFor(() => expect(document.getElementById('choice-dialog-title')?.textContent).toBe('Discard this sample?'));
    expect(document.querySelector('.modal-dialog').textContent).toContain('Your entries will be lost.');
    expect([...document.querySelectorAll('.modal-dialog button')].map((b) => [b.textContent, b.className]))
      .toEqual([['Keep editing', 'btn-primary'], ['Discard', 'btn-secondary']]);
    await tapPhotoChoice('Keep editing');
    await new Promise((r) => setTimeout(r, 0));
    expect(navigate).not.toHaveBeenCalled();
    expect(gpsUnsubscribe).not.toHaveBeenCalled();
  });

  it('Back on the form with typed entries asks first, then Discard leaves and drops the draft', async () => {
    await renderSampleEntry('proj-1');
    await startScanner.mock.calls[0][1]('S-100');
    await new Promise((r) => setTimeout(r, 0));
    document.getElementById('skip-photo-btn').click();
    await vi.waitFor(() => expect(document.querySelector('#metadata-fields input')).not.toBeNull());
    typeSite('River A');

    document.querySelector('[data-view="sample-entry"] .btn-back').click();
    await tapPhotoChoice('Discard');
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('#/project/proj-1'));
    expect(readFormDraft()).toBeNull();
  });

  it('a photo taken at the prompt counts as an entry', async () => {
    const file = new File(['data'], 'River_Study_S-100.jpg', { type: 'image/jpeg' });
    await renderEntryForm('proj-1', SITE, 'S-100', undefined, file);
    expect(hasUnsavedInput()).toBe(true);
  });

  it('a reload opens the form again with the entries, without the camera', async () => {
    await renderEntryForm('proj-1', SITE, 'S-100');
    typeSite('River A');
    document.getElementById('sample-datetime').value = '2026-02-01T08:00';
    reloadPage();

    await renderSampleEntry('proj-1');

    expect(startScanner).not.toHaveBeenCalled();
    expect(document.getElementById('scanner-container').style.display).toBe('none');
    expect(document.getElementById('sample-form').style.display).toBe('');
    expect(document.getElementById('display-sample-id').textContent).toBe('S-100');
    expect(document.getElementById('sample-datetime').value).toBe('2026-02-01T08:00');
    expect(hasUnsavedInput()).toBe(true);
  });

  it('Keep editing after Android Back keeps the photo', async () => {
    const file = new File(['data'], 'River_Study_S-100.jpg', { type: 'image/jpeg' });
    await renderEntryForm('proj-1', SITE, 'S-100', undefined, file);
    reloadPage();

    await renderSampleEntry('proj-1');

    expect(document.getElementById('photo-section').textContent).toContain('River_Study_S-100.jpg');
  });

  it('a restored update still updates the same sample', async () => {
    getSample.mockResolvedValue({ id: 'existing-s1', sampleId: 'S-100', scannedAt: '2026-01-15T09:30', latitude: 44.5, longitude: -76.3, gpsAccuracy: 6, metadata: { Site: 'Old' } });
    updateSample.mockResolvedValue(undefined);
    await renderEntryForm('proj-1', SITE, 'S-100', 'existing-s1');
    typeSite('New');
    reloadPage();

    await renderSampleEntry('proj-1');
    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(updateSample).toHaveBeenCalledTimes(1));
    expect(updateSample.mock.calls[0][0]).toBe('existing-s1');
    expect(updateSample.mock.calls[0][1].metadata).toMatchObject({ Site: 'New' });
    expect(createSample).not.toHaveBeenCalled();
  });

  it('a save drops the draft', async () => {
    await renderEntryForm('proj-1', SITE, 'S-100');
    typeSite('River A');
    document.getElementById('sample-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('#/project/proj-1'));
    expect(readFormDraft()).toBeNull();
    expect(hasUnsavedInput()).toBe(false);
  });

  it('a draft left by a saved new sample (its clear was lost) is dropped: Scan Sample opens the camera, no "already exists"', async () => {
    await renderEntryForm('proj-1', SITE, 'S-100');
    typeSite('River A');
    // The app was killed after the save: the sample is stored, the draft stayed.
    reloadPage();
    getSampleBySampleId.mockImplementation(async (projectId, sampleId) => (
      sampleId === 'S-100' ? { id: 'saved-s1', sampleId: 'S-100', metadata: { Site: 'River A' } } : null
    ));

    await renderSampleEntry('proj-1');

    expect(confirmDialog).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(startScanner).toHaveBeenCalledTimes(1);
    expect(document.getElementById('scanner-container').style.display).toBe('');
    expect(document.getElementById('sample-form').style.display).toBe('none');
    expect(readFormDraft()).toBeNull();
  });

  it('a new scan after a dropped leftover draft still asks "already exists" for an ID that is in the database', async () => {
    await renderEntryForm('proj-1', SITE, 'S-100');
    reloadPage();
    getSampleBySampleId.mockResolvedValue({ id: 'saved-s1', sampleId: 'S-100', metadata: {} });
    confirmDialog.mockResolvedValue(false);

    await renderSampleEntry('proj-1');
    expect(confirmDialog).not.toHaveBeenCalled();
    await startScanner.mock.calls[0][1]('S-100');
    document.getElementById('skip-photo-btn').click();

    await vi.waitFor(() => expect(confirmDialog).toHaveBeenCalledWith(
      'Sample "S-100" already exists in this project. Update the existing record?',
    ));
  });

  it('a draft of a new sample whose ID is not stored yet still reopens the form', async () => {
    await renderEntryForm('proj-1', SITE, 'S-100');
    typeSite('River A');
    reloadPage();

    await renderSampleEntry('proj-1');

    expect(getSampleBySampleId).toHaveBeenCalledWith('proj-1', 'S-100');
    expect(startScanner).not.toHaveBeenCalled();
    expect(document.getElementById('display-sample-id').textContent).toBe('S-100');
  });

  it('a damaged draft is ignored and the camera starts', async () => {
    saveDraft(window.location.hash, { state: { sampleId: 5 }, baseline: {} });
    await renderSampleEntry('proj-1');
    expect(startScanner).toHaveBeenCalledTimes(1);
  });
});
