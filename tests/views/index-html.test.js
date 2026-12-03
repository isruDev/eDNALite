// tests/views/index-html.test.js
// The view tests build their own small DOM. These tests use the real
// index.html, so markup the views depend on cannot drift from the page.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('../../js/db.js', () => ({
  getAllProjects: vi.fn(),
  getProject: vi.fn(),
  getSample: vi.fn(),
  getSamplesByProject: vi.fn(),
  getSampleBySampleId: vi.fn(),
  createSample: vi.fn(),
  updateSample: vi.fn(),
  deleteSample: vi.fn(),
  deleteProject: vi.fn(),
  createProject: vi.fn(),
  createProjectFromSchema: vi.fn(),
  updateProjectSchema: vi.fn(),
  parseProject: vi.fn(),
}));

vi.mock('../../js/app.js', () => ({ navigate: vi.fn() }));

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

vi.mock('../../js/export.js', () => ({
  generateCSV: vi.fn(),
  generateSQLite: vi.fn(),
  shareOrDownload: vi.fn(),
}));

import { getAllProjects, getProject, getSample, getSamplesByProject, getSampleBySampleId } from '../../js/db.js';
import { startScanner, stopScanner } from '../../js/scanner.js';
import { getCurrentPosition, getGpsStatus, onGpsChange } from '../../js/gps.js';
import { renderHome } from '../../js/views/home.js';
import { renderProjectForm } from '../../js/views/project-form.js';
import { renderProjectDashboard } from '../../js/views/project-dashboard.js';
import { renderSampleEntry } from '../../js/views/sample-entry.js';
import { renderSampleDetail, renderSampleEdit } from '../../js/views/sample-detail.js';
import { renderSettings } from '../../js/views/settings.js';
import { renderAbout } from '../../js/views/about.js';
import { renderOfflineGuide } from '../../js/views/offline-guide.js';

const HTML = readFileSync(join(__dirname, '..', '..', 'index.html'), 'utf8');
const PAGE = new DOMParser().parseFromString(HTML, 'text/html');

const PROJECT = {
  id: 'proj-1',
  title: 'Lake Survey',
  templateId: 'custom',
  updatedAt: '2026-03-17T10:00:00.000Z',
  fields: [
    { key: 'site', label: 'Site', type: 'text', status: 'required' },
    { key: 'blank', label: 'Blank Used', type: 'checkbox', status: 'optional' },
  ],
};
const SAMPLE = {
  id: 'sample-1',
  projectId: 'proj-1',
  sampleId: 'S-001',
  scannedAt: '2026-03-17T10:00',
  latitude: 44.5,
  longitude: -76.3,
  gpsAccuracy: 5,
  metadata: { site: 'North Bank', blank: 'false' },
  editLog: [],
};

/**
 * Returns the name of the view that is showing.
 *
 * @returns {string|undefined} data-view of the active view.
 */
function activeView() {
  return document.querySelector('.view.active')?.dataset.view;
}

describe('index.html markup', () => {
  it('has no duplicate ids', () => {
    const ids = [...PAGE.querySelectorAll('[id]')].map((el) => el.id);
    const duplicates = ids.filter((id, i) => ids.indexOf(id) !== i);
    expect(duplicates).toEqual([]);
  });

  it('every label points at a form control', () => {
    const orphans = [...PAGE.querySelectorAll('label')]
      .filter((label) => !PAGE.getElementById(label.getAttribute('for') ?? '')?.matches('input, select, textarea'))
      .map((label) => label.textContent.trim());
    expect(orphans).toEqual([]);
  });

  it.each([
    ['display-sample-id', 'Sample ID'],
    ['gps-value', 'GPS Location'],
    ['edit-display-sample-id', 'Sample ID'],
    ['edit-gps-value', 'GPS Location'],
  ])('read-only value #%s sits in a group named "%s"', (id, name) => {
    const group = PAGE.getElementById(id).closest('[role="group"]');
    expect(group).not.toBeNull();
    expect(PAGE.getElementById(group.getAttribute('aria-labelledby')).textContent.trim()).toBe(name);
  });

  it('every button states its type, so none submits a form by accident', () => {
    const untyped = [...PAGE.querySelectorAll('button:not([type])')].map((b) => b.id || b.textContent.trim());
    expect(untyped).toEqual([]);
  });

  it('every text input states its keyboard action and autofill behaviour', () => {
    const missing = [...PAGE.querySelectorAll('input[type="text"]')]
      .filter((input) => !input.hasAttribute('enterkeyhint') || !input.hasAttribute('autocomplete'))
      .map((input) => input.id);
    expect(missing).toEqual([]);
  });

  it('lets the user pinch-zoom and extends under the notch', () => {
    const viewport = PAGE.querySelector('meta[name="viewport"]').getAttribute('content');
    expect(viewport).toContain('viewport-fit=cover');
    expect(viewport).not.toMatch(/user-scalable\s*=\s*no|maximum-scale/);
  });
});

describe('app icons', () => {
  const ROOT = join(__dirname, '..', '..');
  const manifest = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));
  const PNG_SIGNATURE = '89504e470d0a1a0a';

  /**
   * Reads the pixel size from a PNG file's header.
   *
   * @param {string} relativePath - Path from the repo root, as written in the manifest.
   * @returns {{ isPng: boolean, size: string }} Whether the file starts with the
   *   PNG signature, and its "WIDTHxHEIGHT".
   */
  function pngInfo(relativePath) {
    const bytes = readFileSync(join(ROOT, relativePath));
    return {
      isPng: bytes.subarray(0, 8).toString('hex') === PNG_SIGNATURE,
      size: `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`,
    };
  }

  it.each(manifest.icons.map((icon) => [icon.src, icon.sizes, icon.purpose]))(
    'manifest icon %s is a %s PNG (%s)',
    (src, sizes) => {
      expect(pngInfo(src)).toEqual({ isPng: true, size: sizes });
    },
  );

  it('the iOS home screen icon is a 180x180 PNG', () => {
    const href = PAGE.querySelector('link[rel="apple-touch-icon"]').getAttribute('href');
    expect(pngInfo(href)).toEqual({ isPng: true, size: '180x180' });
  });
});

describe('every view renders on the real index.html', () => {
  beforeEach(() => {
    document.body.innerHTML = PAGE.body.innerHTML;
    document.querySelectorAll('script').forEach((el) => el.remove());
    vi.clearAllMocks();
    getAllProjects.mockResolvedValue([PROJECT]);
    getProject.mockResolvedValue(PROJECT);
    getSample.mockResolvedValue(SAMPLE);
    getSamplesByProject.mockResolvedValue([SAMPLE]);
    getSampleBySampleId.mockResolvedValue(null);
    startScanner.mockResolvedValue({});
    stopScanner.mockResolvedValue(undefined);
    getCurrentPosition.mockResolvedValue({ latitude: 44.5, longitude: -76.3, accuracy: 5 });
    getGpsStatus.mockReturnValue({ latitude: 44.5, longitude: -76.3, accuracy: 5, state: 'locked' });
    onGpsChange.mockReturnValue(() => {});
    localStorage.clear();
  });

  it('home lists the project as a link', async () => {
    await renderHome();
    expect(activeView()).toBe('home');
    expect(document.querySelector('#project-list .project-card h2').textContent).toBe('Lake Survey');
  });

  it('project form: new, then edit', async () => {
    await renderProjectForm();
    expect(activeView()).toBe('project-form');
    expect(document.getElementById('form-title').textContent).toBe('New Project');

    // The app shows each form at its own route, so each has its own draft;
    // here both render at one hash, so the new-project draft is dropped.
    localStorage.clear();
    await renderProjectForm('proj-1');
    expect(document.getElementById('form-title').textContent).toBe('Edit Project');
    expect(document.getElementById('project-title-input').value).toBe('Lake Survey');
    expect(document.querySelectorAll('#field-list .field-row')).toHaveLength(2);
  });

  it('project dashboard shows the project and its sample', async () => {
    await renderProjectDashboard('proj-1');
    expect(activeView()).toBe('project-dashboard');
    expect(document.getElementById('dashboard-title').textContent).toBe('Lake Survey');
    expect(document.querySelectorAll('#sample-list .sample-card')).toHaveLength(1);
  });

  it('scan view: typed ID, photo prompt, then the entry form', async () => {
    await renderSampleEntry('proj-1');
    expect(activeView()).toBe('sample-entry');

    document.getElementById('manual-entry-btn').click();
    const input = document.getElementById('manual-sample-id');
    input.value = 'S-002';
    input.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));
    document.getElementById('skip-photo-btn').click();
    await new Promise((r) => setTimeout(r, 0));

    expect(document.getElementById('sample-form').style.display).toBe('');
    expect(document.getElementById('display-sample-id').textContent).toBe('S-002');
    expect(document.getElementById('gps-value').textContent).toContain('44.500000');
    expect(document.querySelectorAll('#metadata-fields [data-field]')).toHaveLength(2);
  });

  it('sample detail and sample edit show the stored sample', async () => {
    await renderSampleDetail('sample-1');
    expect(activeView()).toBe('sample-detail');
    expect(document.getElementById('sample-detail-content').textContent).toContain('North Bank');

    await renderSampleEdit('sample-1');
    expect(activeView()).toBe('sample-edit');
    expect(document.getElementById('edit-display-sample-id').textContent).toBe('S-001');
    expect(document.getElementById('edit-field-site').value).toBe('North Bank');
  });

  it('settings, about, and both offline guides', async () => {
    await renderSettings();
    expect(activeView()).toBe('settings');
    expect(document.getElementById('settings-content').children.length).toBeGreaterThan(0);

    await renderAbout();
    expect(activeView()).toBe('about');
    expect(document.getElementById('about-content').textContent).toContain('eDNALite');

    await renderOfflineGuide('ios');
    expect(activeView()).toBe('offline-ios');
    await renderOfflineGuide('android');
    expect(activeView()).toBe('offline-android');
    expect(document.getElementById('offline-android-content').textContent).toContain('Chrome');
  });
});
