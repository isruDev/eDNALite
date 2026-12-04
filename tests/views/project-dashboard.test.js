// tests/views/project-dashboard.test.js
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { JSDOM } from 'jsdom';

// Mock modules before importing the view
vi.mock('../../js/db.js', () => ({
  getProject: vi.fn(),
  getSamplesByProject: vi.fn(),
  deleteProject: vi.fn(),
  deleteSample: vi.fn(),
  parseProject: vi.fn(),
}));

vi.mock('../../js/ui.js', () => ({
  $: vi.fn((sel, ctx) => (ctx || document).querySelector(sel)),
  $$: vi.fn((sel, ctx) => Array.from((ctx || document).querySelectorAll(sel))),
  createElement: vi.fn((tag, attrs, text) => {
    const el = document.createElement(tag);
    if (attrs) Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    if (text != null) el.textContent = text;
    return el;
  }),
  clearElement: vi.fn((el) => { el.innerHTML = ''; }),
  showView: vi.fn(),
  showToast: vi.fn(),
  confirmDialog: vi.fn(),
  formatDate: vi.fn((d) => d),
  vibrate: vi.fn(),
}));

vi.mock('../../js/app.js', () => ({
  navigate: vi.fn(),
}));

vi.mock('../../js/export.js', () => ({
  generateCSV: vi.fn(),
  generateSQLite: vi.fn(),
  shareOrDownload: vi.fn(),
}));

import {
  getProject,
  getSamplesByProject,
  deleteProject,
  deleteSample,
  parseProject,
} from '../../js/db.js';
import { showView, showToast, confirmDialog } from '../../js/ui.js';
import { navigate } from '../../js/app.js';
import { shareOrDownload } from '../../js/export.js';
import { metadataSummary } from '../../js/template-share.js';
import { renderProjectDashboard, wireTwoTapConfirm } from '../../js/views/project-dashboard.js';
import { CONFIRM_MIN_GAP_MS } from '../../js/views/confirm-dialog.js';
import { resetModalHistory } from '../../js/modal-history.js';
import { installFakeHistory } from '../support/fake-history.js';

const MOCK_PROJECT = { id: 'proj-1', content: 'Test Project\nSite\nCollector', createdAt: '2026-01-01', updatedAt: '2026-01-01' };
const MOCK_PARSED = { title: 'Test Project', fields: [{ name: 'Site', type: 'text' }, { name: 'Collector', type: 'text' }] };
const MOCK_SAMPLES = [
  { id: 's1', sampleId: 'S-001', scannedAt: '2026-01-01T10:00:00', metadata: { Site: 'River A', Collector: 'Jane' } },
  { id: 's2', sampleId: 'S-002', scannedAt: '2026-01-02T11:00:00', metadata: { Site: 'Lake B', Collector: 'John' } },
];

beforeEach(() => {
  document.body.innerHTML = `
    <div data-view="project-dashboard" class="view">
      <header>
        <button class="btn-back">Back</button>
        <h1 id="dashboard-title"></h1>
        <button class="btn-icon" id="edit-project-btn">Edit</button>
      </header>
      <div id="dashboard-fields" class="field-tags"></div>
      <div class="template-actions">
        <button class="btn-secondary" id="share-template-btn">Share Template</button>
        <button class="btn-secondary" id="copy-summary-btn">Copy Summary</button>
      </div>
      <div class="dashboard-actions">
        <button class="btn-primary btn-large" id="scan-btn">Scan Sample</button>
        <button class="btn-secondary" id="export-btn">Export Data</button>
      </div>
      <div id="sample-count"></div>
      <div id="sample-list"></div>
      <button class="btn-danger" id="delete-project-btn">Delete Project</button>
    </div>
  `;
  vi.clearAllMocks();
  getProject.mockResolvedValue(MOCK_PROJECT);
  parseProject.mockReturnValue(MOCK_PARSED);
  getSamplesByProject.mockResolvedValue(MOCK_SAMPLES);
});

describe('renderProjectDashboard', () => {
  it('renders project title', async () => {
    await renderProjectDashboard('proj-1');
    expect(document.getElementById('dashboard-title').textContent).toBe('Test Project');
  });

  it('renders field tags for each custom field', async () => {
    await renderProjectDashboard('proj-1');
    const tags = document.querySelectorAll('#dashboard-fields .field-tag');
    expect(tags).toHaveLength(2);
    expect(tags[0].textContent).toBe('Site');
    expect(tags[1].textContent).toBe('Collector');
  });

  it('renders the title and field labels of a v2 (template-based) project', async () => {
    getProject.mockResolvedValue({
      id: 'proj-1', title: 'Lake Template', templateId: 'aquatic',
      fields: [{ key: 'volume_filtered_ml', label: 'Volume Filtered (mL)', type: 'number', status: 'required' }],
    });
    await renderProjectDashboard('proj-1');
    expect(document.getElementById('dashboard-title').textContent).toBe('Lake Template');
    expect(document.getElementById('dashboard-fields').textContent).toContain('Volume Filtered (mL)');
  });

  it('sample card preview names fields by label, not by storage key', async () => {
    getProject.mockResolvedValue({
      id: 'proj-1', title: 'Lake Template', templateId: 'custom',
      fields: [{ key: 'custom_1a2b3c4d', label: 'Weather', type: 'text', status: 'optional' }],
    });
    getSamplesByProject.mockResolvedValue([
      { id: 's1', sampleId: 'S-001', scannedAt: '2026-01-01T10:00', metadata: { custom_1a2b3c4d: 'Sunny', removed_field: 'kept' } },
    ]);
    await renderProjectDashboard('proj-1');
    expect(document.querySelector('.sample-preview').textContent).toBe('Weather: Sunny · removed_field: kept');
  });

  it('shows sample count', async () => {
    await renderProjectDashboard('proj-1');
    expect(document.getElementById('sample-count').textContent).toContain('2');
  });

  it('renders a card for each sample', async () => {
    await renderProjectDashboard('proj-1');
    const cards = document.querySelectorAll('#sample-list .sample-card');
    expect(cards).toHaveLength(2);
  });

  it('sample card shows sampleId', async () => {
    await renderProjectDashboard('proj-1');
    const first = document.querySelector('#sample-list .sample-card');
    expect(first.textContent).toContain('S-001');
  });

  it('export button is disabled when there are no samples', async () => {
    getSamplesByProject.mockResolvedValue([]);
    await renderProjectDashboard('proj-1');
    expect(document.getElementById('export-btn').disabled).toBe(true);
  });

  it('export button is enabled when samples exist', async () => {
    await renderProjectDashboard('proj-1');
    expect(document.getElementById('export-btn').disabled).toBe(false);
  });

  it('back button navigates home', async () => {
    await renderProjectDashboard('proj-1');
    document.querySelector('.btn-back').click();
    expect(navigate).toHaveBeenCalledWith('#/');
  });

  it('scan button navigates to scan view', async () => {
    await renderProjectDashboard('proj-1');
    document.getElementById('scan-btn').click();
    expect(navigate).toHaveBeenCalledWith('#/project/proj-1/scan');
  });

  it('edit button navigates to project edit form', async () => {
    await renderProjectDashboard('proj-1');
    document.getElementById('edit-project-btn').click();
    expect(navigate).toHaveBeenCalledWith('#/project/proj-1/edit');
  });

  describe('Delete Project', () => {
    /** @type {ReturnType<typeof installFakeHistory>} */
    let fake;
    /** @type {import('vitest').MockInstance} */
    let now;

    beforeEach(() => {
      fake = installFakeHistory();
      now = vi.spyOn(Date, 'now').mockReturnValue(50_000);
    });

    afterEach(() => {
      document.querySelectorAll('.modal-overlay').forEach((el) => el.remove());
      resetModalHistory();
      vi.restoreAllMocks();
    });

    /**
     * Returns the confirm dialog button with the given text.
     *
     * @param {string} text - Button text.
     * @returns {HTMLButtonElement|undefined} The button.
     */
    const dialogButton = (text) =>
      [...document.querySelectorAll('.confirm-dialog button')].find((b) => b.textContent === text);

    /**
     * Taps Delete in the confirm dialog after the minimum gap and waits for the delete.
     *
     * @returns {Promise<void>}
     */
    const confirmDelete = async () => {
      now.mockReturnValue(50_000 + CONFIRM_MIN_GAP_MS);
      dialogButton('Delete').click();
      await new Promise((r) => setTimeout(r, 0));
    };

    it('asks first, naming the project and its sample count', async () => {
      await renderProjectDashboard('proj-1');
      document.getElementById('delete-project-btn').click();

      const dialog = document.querySelector('.confirm-dialog');
      expect(dialog.textContent).toContain('Delete Test Project and its 2 samples? This cannot be undone.');
      expect(deleteProject).not.toHaveBeenCalled();
    });

    it('says "1 sample" for a project with one sample', async () => {
      getSamplesByProject.mockResolvedValue([MOCK_SAMPLES[0]]);
      await renderProjectDashboard('proj-1');
      document.getElementById('delete-project-btn').click();
      expect(document.querySelector('.confirm-dialog').textContent).toContain('Delete Test Project and its 1 sample? This cannot be undone.');
    });

    it('says so when the project has no samples', async () => {
      getSamplesByProject.mockResolvedValue([]);
      await renderProjectDashboard('proj-1');
      document.getElementById('delete-project-btn').click();
      expect(document.querySelector('.confirm-dialog').textContent).toContain('Delete Test Project? It has no samples. This cannot be undone.');
    });

    it('Cancel keeps the project', async () => {
      await renderProjectDashboard('proj-1');
      document.getElementById('delete-project-btn').click();
      now.mockReturnValue(50_000 + CONFIRM_MIN_GAP_MS);
      dialogButton('Cancel').click();
      await new Promise((r) => setTimeout(r, 0));

      expect(document.querySelector('.confirm-dialog')).toBeNull();
      expect(deleteProject).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
    });

    it('a double tap does not delete: the second tap lands too soon', async () => {
      await renderProjectDashboard('proj-1');
      const btn = document.getElementById('delete-project-btn');
      btn.click();
      btn.click();
      dialogButton('Delete').click();
      await new Promise((r) => setTimeout(r, 0));

      expect(deleteProject).not.toHaveBeenCalled();
      expect(document.querySelectorAll('.confirm-dialog')).toHaveLength(1);
    });

    it('Delete deletes the project with its samples and goes home', async () => {
      deleteProject.mockResolvedValue(undefined);
      await renderProjectDashboard('proj-1');
      document.getElementById('delete-project-btn').click();
      await confirmDelete();

      // deleteProject removes the project's samples in the same transaction.
      expect(deleteProject).toHaveBeenCalledWith('proj-1');
      expect(deleteSample).not.toHaveBeenCalled();
      expect(showToast).toHaveBeenCalledWith('Project deleted');
      expect(navigate).toHaveBeenCalledWith('#/');
    });

    it('stays on the dashboard and says so when the delete fails', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      deleteProject.mockRejectedValue(new Error('blocked'));

      await renderProjectDashboard('proj-1');
      document.getElementById('delete-project-btn').click();
      await confirmDelete();

      expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Project not deleted'), 'error');
      expect(navigate).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalled();
    });

    it('a second dialog is not opened while one is showing', async () => {
      await renderProjectDashboard('proj-1');
      const btn = document.getElementById('delete-project-btn');
      btn.click();
      now.mockReturnValue(50_000 + CONFIRM_MIN_GAP_MS);
      btn.click();
      expect(document.querySelectorAll('.confirm-dialog')).toHaveLength(1);
    });
  });

  it('each sample card is a link to its sample', async () => {
    await renderProjectDashboard('proj-1');
    const cards = document.querySelectorAll('#sample-list .sample-card');
    expect([...cards].map((c) => c.tagName)).toEqual(['A', 'A']);
    expect([...cards].map((c) => c.getAttribute('href'))).toEqual(['#/sample/s1', '#/sample/s2']);
  });

  it('redirects to home with toast when project not found', async () => {
    getProject.mockResolvedValue(undefined);
    await renderProjectDashboard('nonexistent-id');
    expect(navigate).toHaveBeenCalledWith('#/');
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('not found'), 'error');
  });
});

describe('template sharing', () => {
  const SCHEMA = {
    title: 'Test Project',
    templateId: null,
    fields: [
      { key: 'Site', label: 'Site', type: 'text', status: 'optional' },
      { key: 'Collector', label: 'Collector', type: 'text', status: 'optional' },
    ],
  };

  it('Share Template sends the project fields as a JSON template file', async () => {
    await renderProjectDashboard('proj-1');
    await document.getElementById('share-template-btn').onclick();

    expect(shareOrDownload).toHaveBeenCalledTimes(1);
    const [text, filename, mime] = shareOrDownload.mock.calls[0];
    expect(JSON.parse(text)).toMatchObject({ format: 'ednalite-template', title: 'Test Project', fields: SCHEMA.fields });
    expect(filename).toBe('Test_Project_template.json');
    expect(mime).toBe('application/json');
  });

  it('Share Template shows an error toast when sharing fails', async () => {
    shareOrDownload.mockRejectedValueOnce(new Error('boom'));
    await renderProjectDashboard('proj-1');
    await document.getElementById('share-template-btn').onclick();
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/template/i), 'error');
  });

  describe('Share Template that ends in a download (#49)', () => {
    /**
     * Lets pending promise callbacks and timers of the current turn run.
     *
     * @returns {Promise<void>}
     */
    const settle = () => new Promise((r) => setTimeout(r, 0));

    /**
     * Returns the labels of the buttons in the open dialog, top to bottom.
     *
     * @returns {string[]} Button labels.
     */
    const buttonLabels = () => [...document.querySelectorAll('.modal-dialog button')].map((b) => b.textContent);

    /**
     * Finds a button in the open dialog by its label.
     *
     * @param {string} text - Exact button text.
     * @returns {HTMLButtonElement|undefined} The button, if the dialog shows it.
     */
    const button = (text) => [...document.querySelectorAll('.modal-dialog button')].find((b) => b.textContent === text);

    /**
     * Taps Share Template without waiting for its question to close.
     *
     * @returns {Promise<{ done: Promise<void> }>} The pending share, after the first question shows.
     */
    async function tapShareTemplate() {
      await renderProjectDashboard('proj-1');
      const done = document.getElementById('share-template-btn').onclick();
      await settle();
      return { done };
    }

    it.each(['downloaded', 'refused-downloaded'])('%s: asks if the file saved and names no exact file', async (outcome) => {
      shareOrDownload.mockResolvedValueOnce(outcome);
      await tapShareTemplate();

      expect(document.getElementById('choice-dialog-title').textContent).toBe('Did the template file save?');
      expect(buttonLabels()).toEqual(['Try again', 'Yes, it saved', 'Not now']);
      expect(document.querySelector('.modal-dialog').textContent).toContain('Its name starts with Test_Project_template.');
      expect(document.querySelector('.choice-dialog-name')).toBeNull();
      expect(document.querySelector('.modal-dialog').textContent).not.toContain('Saved to Downloads');
      expect(showToast).not.toHaveBeenCalled();
    });

    it('Yes, it saved says so without a file name', async () => {
      shareOrDownload.mockResolvedValueOnce('downloaded');
      const { done } = await tapShareTemplate();

      button('Yes, it saved').click();
      await done;

      expect(document.querySelector('.modal-overlay')).toBeNull();
      expect(showToast).toHaveBeenCalledWith('Template file saved.');
    });

    it('Not now closes and says nothing', async () => {
      shareOrDownload.mockResolvedValueOnce('downloaded');
      const { done } = await tapShareTemplate();

      button('Not now').click();
      await done;

      expect(document.querySelector('.modal-overlay')).toBeNull();
      expect(showToast).not.toHaveBeenCalled();
    });

    it('Try again hands the file over again and asks again', async () => {
      shareOrDownload.mockResolvedValueOnce('downloaded').mockResolvedValueOnce('downloaded');
      await tapShareTemplate();

      button('Try again').click();
      await settle();

      expect(shareOrDownload).toHaveBeenCalledTimes(2);
      expect(shareOrDownload.mock.calls[1][1]).toBe('Test_Project_template.json');
      expect(document.getElementById('choice-dialog-title').textContent).toBe('Did the template file save?');
    });

    it('a Try again that fails is reported and ends the question', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      shareOrDownload.mockResolvedValueOnce('downloaded').mockRejectedValueOnce(new Error('boom'));
      const { done } = await tapShareTemplate();

      button('Try again').click();
      await done;

      expect(document.querySelector('.modal-overlay')).toBeNull();
      expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/template/i), 'error');
    });
  });

  it('Copy Summary puts the metadata summary on the clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    await renderProjectDashboard('proj-1');
    await document.getElementById('copy-summary-btn').onclick();

    expect(writeText).toHaveBeenCalledWith(metadataSummary(SCHEMA));
    expect(showToast).toHaveBeenCalledWith('Summary copied');
  });

  it('Copy Summary shows an error toast when the clipboard is blocked', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    await renderProjectDashboard('proj-1');
    await document.getElementById('copy-summary-btn').onclick();

    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/copy/i), 'error');
  });
});

describe('wireTwoTapConfirm', () => {
  /** @type {HTMLButtonElement} */
  let btn;
  /** @type {import('vitest').MockInstance} */
  let now;
  /** @type {import('vitest').Mock} */
  let onConfirm;

  beforeEach(() => {
    btn = document.createElement('button');
    document.body.appendChild(btn);
    now = vi.spyOn(Date, 'now').mockReturnValue(80_000);
    onConfirm = vi.fn().mockResolvedValue(undefined);
    wireTwoTapConfirm(btn, 'Delete Sample', onConfirm);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('a double tap does not confirm: a second tap within the minimum gap is ignored', async () => {
    btn.click();
    now.mockReturnValue(80_000 + CONFIRM_MIN_GAP_MS - 1);
    btn.click();
    await Promise.resolve();

    expect(onConfirm).not.toHaveBeenCalled();
    expect(btn.classList.contains('confirming')).toBe(true);
  });

  it('a second tap after the minimum gap confirms', async () => {
    btn.click();
    now.mockReturnValue(80_000 + CONFIRM_MIN_GAP_MS);
    btn.click();
    await Promise.resolve();

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(btn.classList.contains('confirming')).toBe(false);
    expect(btn.textContent).toBe('Delete Sample');
  });
});
