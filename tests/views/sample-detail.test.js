// tests/views/sample-detail.test.js
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../js/db.js', () => ({
  getSample: vi.fn(),
  getProject: vi.fn(),
  parseProject: vi.fn(),
  updateSample: vi.fn(),
  deleteSample: vi.fn(),
}));

vi.mock('../../js/ui.js', () => ({
  $: vi.fn((sel) => document.querySelector(sel)),
  showView: vi.fn(),
  showToast: vi.fn(),
  confirmDialog: vi.fn(),
  vibrate: vi.fn(),
  clearElement: vi.fn((el) => { el.innerHTML = ''; }),
  formatDate: vi.fn((d) => `formatted:${d}`),
}));

vi.mock('../../js/app.js', () => ({
  navigate: vi.fn(),
}));

vi.mock('../../js/photo.js', () => ({
  capturePhoto: vi.fn(),
  downloadPhoto: vi.fn(),
  sharePhoto: vi.fn(),
}));

import { getSample, getProject, parseProject, updateSample, deleteSample } from '../../js/db.js';
import { showView, showToast, confirmDialog, vibrate } from '../../js/ui.js';
import { navigate } from '../../js/app.js';
import { capturePhoto, downloadPhoto, sharePhoto } from '../../js/photo.js';
import { releaseForm, readFormDraft } from '../../js/views/unsaved-guard.js';
import { hasUnsavedInput } from '../../js/unsaved-input.js';
import { saveDraft } from '../../js/form-draft.js';

/**
 * Waits for a choice dialog (photo or discard) and taps one of its buttons.
 *
 * @param {string} label - Button text, e.g. 'Save to phone' or 'Keep editing'.
 * @returns {Promise<void>} Resolves after the tap.
 */
async function tapChoice(label) {
  let button;
  await vi.waitFor(() => {
    button = [...document.querySelectorAll('.modal-dialog button')].find((b) => b.textContent === label);
    expect(button).toBeDefined();
  });
  button.click();
}
import { renderSampleDetail, renderSampleEdit } from '../../js/views/sample-detail.js';

const MOCK_PROJECT = { id: 'proj-1', content: 'River Study\nSite\nCollector' };
const MOCK_PARSED = { title: 'River Study', fields: [{ name: 'Site', type: 'text' }, { name: 'Collector', type: 'text' }] };
const MOCK_SAMPLE = {
  id: 'sample-1',
  projectId: 'proj-1',
  sampleId: 'S-001',
  scannedAt: '2026-01-15T09:30:00',
  latitude: 47.6062,
  longitude: -122.3321,
  gpsAccuracy: 5,
  metadata: { Site: 'River A', Collector: 'Jane' },
  createdAt: '2026-01-15T09:30:00',
  updatedAt: '2026-01-15T09:30:00',
};

function buildDetailDOM() {
  document.body.innerHTML = `
    <div data-view="sample-detail" class="view">
      <header>
        <button class="btn-back">Back</button>
        <h1>Sample Details</h1>
        <button class="btn-icon" id="edit-sample-btn">Edit</button>
      </header>
      <div id="sample-detail-content"></div>
      <button class="btn-danger" id="delete-sample-btn">Delete Sample</button>
    </div>
    <div data-view="sample-edit" class="view">
      <header>
        <button class="btn-back">Cancel</button>
        <h1>Edit Sample</h1>
      </header>
      <form id="edit-sample-form">
        <div class="form-field" role="group" aria-labelledby="sample-id-label">
          <span class="field-label" id="sample-id-label">Sample ID</span>
          <p id="edit-display-sample-id" class="readonly-value"></p>
        </div>
        <div class="form-field">
          <label for="edit-sample-datetime">Date / Time</label>
          <input type="datetime-local" id="edit-sample-datetime">
        </div>
        <div class="form-field" id="edit-gps-display">
          <span class="field-label">GPS Location</span>
          <p id="edit-gps-value"></p>
        </div>
        <div id="edit-metadata-fields"></div>
        <button type="submit" class="btn-primary">Save Changes</button>
      </form>
    </div>
  `;
}

beforeEach(() => {
  buildDetailDOM();
  vi.clearAllMocks();
  localStorage.clear();
  releaseForm();
  getSample.mockResolvedValue(MOCK_SAMPLE);
  getProject.mockResolvedValue(MOCK_PROJECT);
  parseProject.mockReturnValue(MOCK_PARSED);
  updateSample.mockResolvedValue(undefined);
  deleteSample.mockResolvedValue(undefined);
  capturePhoto.mockResolvedValue(null);
  downloadPhoto.mockResolvedValue('downloaded');
  sharePhoto.mockResolvedValue('shared');
});

describe('renderSampleDetail', () => {
  it('redirects to home with toast when sample not found', async () => {
    getSample.mockResolvedValue(undefined);
    await renderSampleDetail('nonexistent-id');
    expect(navigate).toHaveBeenCalledWith('#/');
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('not found'), 'error');
  });

  it('redirects to home with toast when parent project not found', async () => {
    getSample.mockResolvedValue(MOCK_SAMPLE);
    getProject.mockResolvedValue(undefined);
    await renderSampleDetail('sample-1');
    expect(navigate).toHaveBeenCalledWith('#/');
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('not found'), 'error');
  });

  it('renders sample ID in content area', async () => {
    await renderSampleDetail('sample-1');
    expect(document.getElementById('sample-detail-content').textContent).toContain('S-001');
  });

  it('renders formatted date', async () => {
    await renderSampleDetail('sample-1');
    expect(document.getElementById('sample-detail-content').textContent).toContain('formatted:2026-01-15T09:30:00');
  });

  it('renders GPS coordinates', async () => {
    await renderSampleDetail('sample-1');
    const content = document.getElementById('sample-detail-content').textContent;
    expect(content).toContain('47.6062');
    expect(content).toContain('-122.3321');
  });

  it('shows no location message when GPS fields are null', async () => {
    getSample.mockResolvedValue({ ...MOCK_SAMPLE, latitude: null, longitude: null, gpsAccuracy: null });
    await renderSampleDetail('sample-1');
    const content = document.getElementById('sample-detail-content').textContent.toLowerCase();
    expect(content).toContain('no location');
  });

  it('renders each metadata field with its value', async () => {
    await renderSampleDetail('sample-1');
    const content = document.getElementById('sample-detail-content').textContent;
    expect(content).toContain('Site');
    expect(content).toContain('River A');
    expect(content).toContain('Collector');
    expect(content).toContain('Jane');
  });

  it('back button navigates to project dashboard', async () => {
    await renderSampleDetail('sample-1');
    document.querySelector('[data-view="sample-detail"] .btn-back').click();
    expect(navigate).toHaveBeenCalledWith('#/project/proj-1');
  });

  it('edit button navigates to sample edit view', async () => {
    await renderSampleDetail('sample-1');
    document.getElementById('edit-sample-btn').click();
    expect(navigate).toHaveBeenCalledWith('#/sample/sample-1/edit');
  });

  it('delete button uses tap-to-confirm: second tap deletes sample', async () => {
    await renderSampleDetail('sample-1');
    const btn = document.getElementById('delete-sample-btn');
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000);

    btn.click();
    expect(btn.classList.contains('confirming')).toBe(true);

    // The second tap comes after the double-tap gap (CONFIRM_MIN_GAP_MS).
    now.mockReturnValue(2_000);
    await btn.click();
    await new Promise((r) => setTimeout(r, 0));
    now.mockRestore();

    expect(deleteSample).toHaveBeenCalledWith('sample-1');
    expect(navigate).toHaveBeenCalledWith('#/project/proj-1');
  });

  it('delete button: stays on the sample and says so when the delete fails', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    deleteSample.mockRejectedValue(new Error('blocked'));
    await renderSampleDetail('sample-1');
    const btn = document.getElementById('delete-sample-btn');
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    btn.click();
    now.mockReturnValue(2_000);
    btn.click();
    await new Promise((r) => setTimeout(r, 0));
    now.mockRestore();

    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Sample not deleted'), 'error');
    expect(navigate).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('shows photo filename when sample has photoFilename', async () => {
    getSample.mockResolvedValue({ ...MOCK_SAMPLE, photoFilename: 'River_Study_S-001.jpg' });
    await renderSampleDetail('sample-1');
    const content = document.getElementById('sample-detail-content').textContent;
    expect(content).toContain('River_Study_S-001.jpg');
  });

  it('shows Retake Photo button when sample has photoFilename', async () => {
    getSample.mockResolvedValue({ ...MOCK_SAMPLE, photoFilename: 'River_Study_S-001.jpg' });
    await renderSampleDetail('sample-1');
    const retakeBtn = document.getElementById('retake-photo-detail-btn');
    expect(retakeBtn).not.toBeNull();
  });

  it('shows Add Photo button when sample has no photoFilename', async () => {
    await renderSampleDetail('sample-1');
    const addBtn = document.getElementById('add-photo-detail-btn');
    expect(addBtn).not.toBeNull();
  });

  it('Add Photo asks how to save the photo; Save to phone downloads it and records its filename', async () => {
    const photo = new File(['data'], 'River_Study_S-001.jpg', { type: 'image/jpeg' });
    capturePhoto.mockResolvedValue(photo);
    downloadPhoto.mockResolvedValue('downloaded');
    await renderSampleDetail('sample-1');

    document.getElementById('add-photo-detail-btn').click();
    await tapChoice('Save to phone');
    // A download gives no sign that it saved: the user confirms it (#44).
    await tapChoice('Yes, it saved');
    await vi.waitFor(() => expect(showToast).toHaveBeenCalledWith('Photo added'));

    expect(capturePhoto).toHaveBeenCalledWith('River Study', 'S-001');
    expect(downloadPhoto).toHaveBeenCalledWith(photo);
    expect(updateSample).toHaveBeenCalledWith('sample-1', { photoFilename: 'River_Study_S-001.jpg' });
  });

  it('Retake Photo: a closed share sheet is not a save; the choice stays until the photo is saved', async () => {
    getSample.mockResolvedValue({ ...MOCK_SAMPLE, photoFilename: 'old.jpg' });
    const photo = new File(['data'], 'River_Study_S-001.jpg', { type: 'image/jpeg' });
    capturePhoto.mockResolvedValue(photo);
    sharePhoto.mockResolvedValueOnce('dismissed').mockResolvedValueOnce('shared');
    await renderSampleDetail('sample-1');

    document.getElementById('retake-photo-detail-btn').click();
    await tapChoice('Send / share');
    await vi.waitFor(() => expect(document.getElementById('choice-dialog-title')?.textContent).toBe('Photo not saved yet'));
    expect(updateSample).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();

    await tapChoice('Send / share');
    await vi.waitFor(() => expect(showToast).toHaveBeenCalledWith('Photo retaken'));
    expect(sharePhoto).toHaveBeenCalledTimes(2);
    expect(updateSample).toHaveBeenCalledWith('sample-1', { photoFilename: 'River_Study_S-001.jpg' });
  });

  it('Not now leaves the record alone and says the photo was not saved, without blaming storage', async () => {
    capturePhoto.mockResolvedValue(new File(['data'], 'River_Study_S-001.jpg', { type: 'image/jpeg' }));
    await renderSampleDetail('sample-1');

    document.getElementById('add-photo-detail-btn').click();
    await tapChoice('Not now');
    await vi.waitFor(() => expect(showToast).toHaveBeenCalled());

    const [message, type] = showToast.mock.calls[0];
    expect(message).toContain('Photo not saved');
    expect(message).toContain('Add Photo');
    expect(message).not.toMatch(/storage/i);
    expect(type).toBe('warning');
    expect(updateSample).not.toHaveBeenCalled();
    expect(downloadPhoto).not.toHaveBeenCalled();
    expect(sharePhoto).not.toHaveBeenCalled();
  });

  it('a photo that was saved but cannot be recorded blames storage', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    capturePhoto.mockResolvedValue(new File(['data'], 'River_Study_S-001.jpg', { type: 'image/jpeg' }));
    sharePhoto.mockResolvedValue('shared');
    updateSample.mockRejectedValue(new Error('QuotaExceededError'));
    await renderSampleDetail('sample-1');

    document.getElementById('add-photo-detail-btn').click();
    await tapChoice('Send / share');
    await vi.waitFor(() => expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/storage/), 'error'));
    consoleError.mockRestore();
  });

  it('shows v2 field labels with values looked up by field key', async () => {
    getProject.mockResolvedValue({
      id: 'proj-1', title: 'Lake', templateId: 'aquatic',
      fields: [
        { key: 'ph', label: 'pH', type: 'number', status: 'optional' },
        { key: 'qaqc_gloves_used', label: 'QA/QC: Sterile Gloves Worn?', type: 'checkbox', status: 'qaqc' },
      ],
    });
    getSample.mockResolvedValue({ ...MOCK_SAMPLE, metadata: { ph: '7.2', qaqc_gloves_used: 'true' } });
    await renderSampleDetail('sample-1');
    const text = document.getElementById('sample-detail-content').textContent;
    expect(text).toContain('pH');
    expect(text).toContain('7.2');
    expect(text).toContain('QA/QC: Sterile Gloves Worn?');
    expect(text).toContain('Yes');
  });

  it('shows the edit history, one line per edit', async () => {
    getSample.mockResolvedValue({
      ...MOCK_SAMPLE,
      editLog: [
        { at: '2026-05-01T14:02:00.000Z', field: 'Site', from: 'River A', to: 'River B' },
        { at: '2026-05-01T14:05:00.000Z', field: 'scannedAt', from: '2026-01-15T09:30', to: '2026-01-15T10:00' },
      ],
    });
    await renderSampleDetail('sample-1');
    const history = document.getElementById('edit-history');
    expect(history).not.toBeNull();
    const items = history.querySelectorAll('li');
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain('Site: River A -> River B');
    expect(items[1].textContent).toContain('Date/Time: 2026-01-15T09:30 -> 2026-01-15T10:00');
  });

  it('edit history uses the field label, not the storage key', async () => {
    getProject.mockResolvedValue({
      id: 'proj-1', title: 'Lake', templateId: 'aquatic',
      fields: [{ key: 'ph', label: 'pH', type: 'number', status: 'optional' }],
    });
    getSample.mockResolvedValue({
      ...MOCK_SAMPLE,
      metadata: { ph: '7.8' },
      editLog: [{ at: '2026-05-01T14:02:00.000Z', field: 'ph', from: '7.6', to: '7.8' }],
    });
    await renderSampleDetail('sample-1');
    expect(document.querySelector('#edit-history li').textContent).toContain('pH: 7.6 -> 7.8');
  });

  it('shows no edit history section when the sample was never edited', async () => {
    await renderSampleDetail('sample-1');
    expect(document.getElementById('edit-history')).toBeNull();
  });

  it('the first tap on Delete arms it and deletes nothing', async () => {
    await renderSampleDetail('sample-1');
    const btn = document.getElementById('delete-sample-btn');
    btn.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(btn.classList.contains('confirming')).toBe(true);
    expect(btn.textContent).toBe('Tap again to confirm');
    expect(deleteSample).not.toHaveBeenCalled();
  });

  it('a Delete armed on one sample is not armed on the next sample opened', async () => {
    await renderSampleDetail('sample-1');
    const btn = document.getElementById('delete-sample-btn');
    btn.click();

    getSample.mockResolvedValue({ ...MOCK_SAMPLE, id: 'sample-2' });
    await renderSampleDetail('sample-2');

    expect(btn.classList.contains('confirming')).toBe(false);
    expect(btn.textContent).toBe('Delete Sample');
    btn.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(deleteSample).not.toHaveBeenCalled();
  });
});

describe('renderSampleEdit', () => {
  it('redirects to home with toast when sample not found', async () => {
    getSample.mockResolvedValue(undefined);
    await renderSampleEdit('nonexistent-id');
    expect(navigate).toHaveBeenCalledWith('#/');
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('not found'), 'error');
  });

  it('displays sample ID as read-only', async () => {
    await renderSampleEdit('sample-1');
    expect(document.getElementById('edit-display-sample-id').textContent).toBe('S-001');
  });

  it('pre-populates datetime input', async () => {
    await renderSampleEdit('sample-1');
    expect(document.getElementById('edit-sample-datetime').value).toBe('2026-01-15T09:30');
  });

  it('renders GPS info from existing sample', async () => {
    await renderSampleEdit('sample-1');
    const gpsText = document.getElementById('edit-gps-value').textContent;
    expect(gpsText).toContain('47.6062');
  });

  it('shows no location when GPS fields are null', async () => {
    getSample.mockResolvedValue({ ...MOCK_SAMPLE, latitude: null, longitude: null, gpsAccuracy: null });
    await renderSampleEdit('sample-1');
    const gpsText = document.getElementById('edit-gps-value').textContent.toLowerCase();
    expect(gpsText).toContain('no location');
  });

  it('pre-populates metadata field inputs', async () => {
    await renderSampleEdit('sample-1');
    const inputs = document.querySelectorAll('#edit-metadata-fields input');
    expect(inputs[0].value).toBe('River A');
    expect(inputs[1].value).toBe('Jane');
  });

  it('edit form for a v2 project saves values under field keys', async () => {
    getProject.mockResolvedValue({
      id: 'proj-1', title: 'Lake', templateId: 'aquatic',
      fields: [{ key: 'ph', label: 'pH', type: 'number', status: 'optional' }],
    });
    getSample.mockResolvedValue({ ...MOCK_SAMPLE, metadata: { ph: '7.2' } });
    await renderSampleEdit('sample-1');

    const input = document.querySelector('#edit-metadata-fields input');
    expect(input.value).toBe('7.2');
    input.value = '7.6';
    document.getElementById('edit-sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));

    expect(updateSample).toHaveBeenCalledWith('sample-1', expect.objectContaining({ metadata: { ph: '7.6' } }));
  });

  it('edit form blocks saving when a required field is cleared', async () => {
    getProject.mockResolvedValue({
      id: 'proj-1', title: 'Lake', templateId: 'aquatic',
      fields: [{ key: 'samplers', label: 'Sampler(s)', type: 'text', status: 'required' }],
    });
    getSample.mockResolvedValue({ ...MOCK_SAMPLE, metadata: { samplers: 'LS' } });
    await renderSampleEdit('sample-1');

    document.querySelector('[data-field="samplers"]').value = '';
    document.getElementById('edit-sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));

    expect(updateSample).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Sampler(s)'), 'error');
  });

  it('calls updateSample with correct data on submit', async () => {
    await renderSampleEdit('sample-1');

    const inputs = document.querySelectorAll('#edit-metadata-fields input');
    inputs[0].value = 'Lake C';
    inputs[1].value = 'Bob';

    document.getElementById('edit-sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));

    expect(updateSample).toHaveBeenCalledWith(
      'sample-1',
      expect.objectContaining({
        sampleId: 'S-001',
        metadata: { Site: 'Lake C', Collector: 'Bob' },
      })
    );
    expect(showToast).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('#/sample/sample-1');
  });

  it('keeps the stored UTC offset unless the date and time are changed', async () => {
    await renderSampleEdit('sample-1');
    document.getElementById('edit-sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await vi.waitFor(() => expect(updateSample).toHaveBeenCalledTimes(1));
    expect(updateSample.mock.calls[0][1]).not.toHaveProperty('scannedAtOffset');

    await renderSampleEdit('sample-1');
    document.getElementById('edit-sample-datetime').value = '2026-06-12T09:14';
    document.getElementById('edit-sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await vi.waitFor(() => expect(updateSample).toHaveBeenCalledTimes(2));
    // vitest runs with TZ=America/Toronto.
    expect(updateSample.mock.calls[1][1]).toMatchObject({ scannedAt: '2026-06-12T09:14', scannedAtOffset: '-04:00' });
  });

  it('stays on the edit form and says what to do when the changes cannot be stored', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    updateSample.mockRejectedValue(new Error('QuotaExceededError'));
    await renderSampleEdit('sample-1');

    document.getElementById('edit-sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));

    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Changes not saved'), 'error');
    expect(navigate).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('cancel button navigates back to detail view', async () => {
    await renderSampleEdit('sample-1');
    document.querySelector('[data-view="sample-edit"] .btn-back').click();
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('#/sample/sample-1'));
  });

  describe('unsaved changes', () => {
    beforeEach(() => {
      localStorage.clear();
      releaseForm();
      window.location.hash = '#/sample/sample-1/edit';
    });

    /**
     * Changes the first metadata input the way typing does.
     *
     * @param {string} value - New value.
     * @returns {void}
     */
    function typeSite(value) {
      const input = document.querySelector('#edit-metadata-fields input');
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }

    it('Back with changed entries asks first; Keep editing stays on the form', async () => {
      await renderSampleEdit('sample-1');
      typeSite('Lake C');
      document.querySelector('[data-view="sample-edit"] .btn-back').click();
      await vi.waitFor(() => expect(document.getElementById('choice-dialog-title')?.textContent).toBe('Discard your changes?'));
      expect([...document.querySelectorAll('.modal-dialog button')].map((b) => [b.textContent, b.className]))
        .toEqual([['Keep editing', 'btn-primary'], ['Discard', 'btn-secondary']]);
      await tapChoice('Keep editing');
      await new Promise((r) => setTimeout(r, 0));
      expect(navigate).not.toHaveBeenCalled();
      expect(hasUnsavedInput()).toBe(true);
    });

    it('Discard leaves the form and drops the draft', async () => {
      await renderSampleEdit('sample-1');
      typeSite('Lake C');
      document.querySelector('[data-view="sample-edit"] .btn-back').click();
      await tapChoice('Discard');
      await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('#/sample/sample-1'));
      expect(readFormDraft()).toBeNull();
    });

    it('a reload brings the changed entries back, still counted as unsaved', async () => {
      await renderSampleEdit('sample-1');
      typeSite('Lake C');
      document.getElementById('edit-sample-datetime').value = '2026-02-01T08:00';
      window.dispatchEvent(new Event('pagehide'));

      releaseForm();
      buildDetailDOM();
      await renderSampleEdit('sample-1');

      expect(document.querySelector('#edit-metadata-fields input').value).toBe('Lake C');
      expect(document.getElementById('edit-sample-datetime').value).toBe('2026-02-01T08:00');
      expect(hasUnsavedInput()).toBe(true);
    });

    it('a damaged draft is ignored and the stored sample is shown', async () => {
      saveDraft('#/sample/sample-1/edit', { state: { scannedAt: 5, metadata: 'x' }, baseline: {} });
      await renderSampleEdit('sample-1');
      expect(document.querySelector('#edit-metadata-fields input').value).toBe('River A');
      expect(document.getElementById('edit-sample-datetime').value).toBe('2026-01-15T09:30');
    });

    it('a save drops the draft', async () => {
      await renderSampleEdit('sample-1');
      typeSite('Lake C');
      document.getElementById('edit-sample-form').dispatchEvent(new Event('submit', { bubbles: true }));
      await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('#/sample/sample-1'));
      expect(readFormDraft()).toBeNull();
      expect(hasUnsavedInput()).toBe(false);
    });
  });

  it('blocks saving when the date and time were cleared', async () => {
    await renderSampleEdit('sample-1');
    document.getElementById('edit-sample-datetime').value = '';

    document.getElementById('edit-sample-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));

    expect(updateSample).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('date and time'), 'error');
  });

  it('saves once when Save Changes is tapped twice', async () => {
    let finishSave;
    updateSample.mockReturnValue(new Promise((resolve) => { finishSave = resolve; }));
    await renderSampleEdit('sample-1');
    const form = document.getElementById('edit-sample-form');

    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    finishSave();
    await new Promise((r) => setTimeout(r, 0));

    expect(updateSample).toHaveBeenCalledTimes(1);
  });

  it('the keyboard Enter key in a field does not save the changes', async () => {
    await renderSampleEdit('sample-1');
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });

    document.getElementById('edit-sample-datetime').dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
  });
});
