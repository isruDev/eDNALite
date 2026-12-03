// tests/views/more-modal.test.js
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../../js/db.js', () => ({
  getAllProjects: vi.fn(),
  createProject: vi.fn(),
  createProjectFromSchema: vi.fn(),
  parseProject: vi.fn((content) => {
    const lines = content.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    if (lines.length === 0) return { title: '', fields: [] };
    const [title, ...rawFields] = lines;
    return { title, fields: rawFields.map(l => ({ name: l, type: 'text' })) };
  }),
}));

vi.mock('../../js/ui.js', () => ({
  pickFile: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../js/views/backup-dialogs.js', () => ({
  backUpAllData: vi.fn(async () => {}),
  restoreBackup: vi.fn(async () => {}),
}));

import { getAllProjects, createProject, createProjectFromSchema } from '../../js/db.js';
import { pickFile, showToast } from '../../js/ui.js';
import { backUpAllData, restoreBackup } from '../../js/views/backup-dialogs.js';
import { templateToJSON } from '../../js/template-share.js';
import { openMoreModal, closeMoreModal } from '../../js/views/more-modal.js';
import { resetModalHistory } from '../../js/modal-history.js';
import { installFakeHistory } from '../support/fake-history.js';

/** @type {ReturnType<typeof installFakeHistory>} */
let fake;

beforeEach(() => {
  document.body.innerHTML = '';
  window.location.hash = '';
  vi.clearAllMocks();
  getAllProjects.mockResolvedValue([]);
  createProject.mockResolvedValue({ id: 'new-proj-1' });
  fake = installFakeHistory();
});

afterEach(() => {
  closeMoreModal();
  resetModalHistory();
  vi.restoreAllMocks();
});

describe('device Back button', () => {
  it('opening the menu adds one history entry', () => {
    openMoreModal();
    expect(fake.index()).toBe(1);
  });

  it('Back closes only the menu and stays on the page', async () => {
    window.location.hash = '#/project/p1';
    await fake.settle();
    openMoreModal();
    expect(document.querySelector('.more-modal-backdrop')).not.toBeNull();
    await fake.userBack();
    expect(document.querySelector('.more-modal-backdrop')).toBeNull();
    expect(window.location.hash).toBe('#/project/p1');
    expect(fake.index()).toBe(0);
  });

  it('the close button removes the history entry', async () => {
    openMoreModal();
    document.querySelector('.more-modal-close').click();
    await fake.settle();
    expect(fake.index()).toBe(0);
  });

  it('a menu route removes the menu entry before it navigates', async () => {
    openMoreModal();
    [...document.querySelectorAll('.more-modal-item')].find((b) => b.textContent === 'Settings').click();
    await fake.settle();
    expect(window.history.go).toHaveBeenCalledWith(-1);
    expect(fake.index()).toBe(0);
    expect(window.location.hash).toBe('#/settings');
  });
});

describe('openMoreModal', () => {
  it('appends a modal overlay to document.body', () => {
    openMoreModal();
    expect(document.querySelector('.more-modal-backdrop')).not.toBeNull();
  });

  it('modal has role=dialog and aria-modal=true', () => {
    openMoreModal();
    const modal = document.querySelector('.more-modal');
    expect(modal.getAttribute('role')).toBe('dialog');
    expect(modal.getAttribute('aria-modal')).toBe('true');
  });

  it('modal has aria-labelledby pointing to the title element id', () => {
    openMoreModal();
    const modal = document.querySelector('.more-modal');
    const labelId = modal.getAttribute('aria-labelledby');
    expect(document.getElementById(labelId)).not.toBeNull();
  });

  it('renders eight menu items', () => {
    openMoreModal();
    const items = document.querySelectorAll('.more-modal-item');
    expect(items).toHaveLength(8);
  });

  it('lists Back up all data and Restore backup after Import Template', () => {
    openMoreModal();
    const labels = Array.from(document.querySelectorAll('.more-modal-item')).map(el => el.textContent.trim());
    expect(labels.slice(1, 4)).toEqual(['Import Template', 'Back up all data', 'Restore backup']);
  });

  it('menu item labels include Create Sample Project, Settings, Offline Access, and About', () => {
    openMoreModal();
    const labels = Array.from(document.querySelectorAll('.more-modal-item')).map(el => el.textContent.trim());
    expect(labels).toContain('Create Sample Project');
    expect(labels).toContain('Settings');
    expect(labels).toContain('Offline Access (iOS)');
    expect(labels).toContain('Offline Access (Android)');
    expect(labels).toContain('About eDNALite');
    expect(labels).toContain('Import Template');
  });

  it('renders a close button inside the modal header', () => {
    openMoreModal();
    expect(document.querySelector('.more-modal-close')).not.toBeNull();
  });
});

describe('closeMoreModal', () => {
  it('removes the modal overlay from the DOM', () => {
    openMoreModal();
    closeMoreModal();
    expect(document.querySelector('.more-modal-backdrop')).toBeNull();
  });

  it('is safe to call when no modal is open', () => {
    expect(() => closeMoreModal()).not.toThrow();
  });
});

describe('modal dismiss', () => {
  it('X close button click removes the modal', () => {
    openMoreModal();
    document.querySelector('.more-modal-close').click();
    expect(document.querySelector('.more-modal-backdrop')).toBeNull();
  });

  it('backdrop click (outside modal card) removes the modal', () => {
    openMoreModal();
    document.querySelector('.more-modal-backdrop').click();
    expect(document.querySelector('.more-modal-backdrop')).toBeNull();
  });

  it('clicking inside the modal card does not dismiss', () => {
    openMoreModal();
    document.querySelector('.more-modal').click();
    expect(document.querySelector('.more-modal-backdrop')).not.toBeNull();
  });
});

describe('modal keyboard, focus, and scroll behaviour', () => {
  /**
   * Presses a key on the document, as a hardware keyboard does.
   *
   * @param {string} key - KeyboardEvent.key value.
   * @param {boolean} [shiftKey=false] - Whether Shift is held.
   * @returns {KeyboardEvent} The dispatched event.
   */
  function press(key, shiftKey = false) {
    const event = new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true });
    document.dispatchEvent(event);
    return event;
  }

  it('Escape closes the modal', () => {
    openMoreModal();
    press('Escape');
    expect(document.querySelector('.more-modal-backdrop')).toBeNull();
  });

  it('Escape does nothing once the modal is closed', () => {
    openMoreModal();
    closeMoreModal();
    expect(press('Escape').defaultPrevented).toBe(false);
  });

  it('moves focus into the modal when it opens', () => {
    openMoreModal();
    expect(document.querySelector('.more-modal').contains(document.activeElement)).toBe(true);
  });

  it('Tab on the last control wraps to the first', () => {
    openMoreModal();
    const controls = document.querySelectorAll('.more-modal button');
    controls[controls.length - 1].focus();

    const event = press('Tab');

    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(controls[0]);
  });

  it('Shift+Tab on the first control wraps to the last', () => {
    openMoreModal();
    const controls = document.querySelectorAll('.more-modal button');
    controls[0].focus();

    press('Tab', true);

    expect(document.activeElement).toBe(controls[controls.length - 1]);
  });

  it('Tab between controls inside the modal is left to the browser', () => {
    openMoreModal();
    document.querySelectorAll('.more-modal button')[1].focus();
    expect(press('Tab').defaultPrevented).toBe(false);
  });

  it('returns focus to the button that opened it', () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    openMoreModal();

    closeMoreModal();

    expect(document.activeElement).toBe(opener);
  });

  it('locks page scrolling while open and unlocks it on close', () => {
    openMoreModal();
    expect(document.body.classList.contains('modal-open')).toBe(true);
    closeMoreModal();
    expect(document.body.classList.contains('modal-open')).toBe(false);
  });

  it('a route change (system back) closes the modal', () => {
    openMoreModal();
    window.dispatchEvent(new Event('hashchange'));
    expect(document.querySelector('.more-modal-backdrop')).toBeNull();
  });

  it('opening twice keeps one modal', () => {
    openMoreModal();
    openMoreModal();
    expect(document.querySelectorAll('.more-modal-backdrop')).toHaveLength(1);
  });
});

describe('menu action failure', () => {
  it('says the action failed and closes the modal', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    createProject.mockRejectedValue(new Error('QuotaExceededError'));
    openMoreModal();
    const item = [...document.querySelectorAll('.more-modal-item')].find((b) => b.textContent === 'Create Sample Project');

    item.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Create Sample Project failed'), 'error');
    expect(document.querySelector('.more-modal-backdrop')).toBeNull();
  });
});

describe('menu item navigation', () => {
  it('iOS item closes modal and sets hash to #/offline/ios', async () => {
    openMoreModal();
    const items = Array.from(document.querySelectorAll('.more-modal-item'));
    const iosItem = items.find(el => el.textContent.includes('iOS'));
    iosItem.click();
    expect(document.querySelector('.more-modal-backdrop')).toBeNull();
    await fake.settle();
    expect(window.location.hash).toBe('#/offline/ios');
  });

  it('Android item closes modal and sets hash to #/offline/android', async () => {
    openMoreModal();
    const items = Array.from(document.querySelectorAll('.more-modal-item'));
    const androidItem = items.find(el => el.textContent.includes('Android'));
    androidItem.click();
    expect(document.querySelector('.more-modal-backdrop')).toBeNull();
    await fake.settle();
    expect(window.location.hash).toBe('#/offline/android');
  });

  it('About item closes modal and sets hash to #/about', async () => {
    openMoreModal();
    const items = Array.from(document.querySelectorAll('.more-modal-item'));
    const aboutItem = items.find(el => el.textContent.includes('About'));
    aboutItem.click();
    expect(document.querySelector('.more-modal-backdrop')).toBeNull();
    await fake.settle();
    expect(window.location.hash).toBe('#/about');
  });
});

describe('Create Sample Project menu item', () => {
  /**
   * Finds and returns the Create Sample Project button from the opened modal.
   *
   * @returns {HTMLButtonElement}
   */
  function findCreateItem() {
    const items = Array.from(document.querySelectorAll('.more-modal-item'));
    return items.find(el => el.textContent.trim() === 'Create Sample Project');
  }

  it('creates a project with the "Sample Project" template and navigates to it', async () => {
    getAllProjects.mockResolvedValue([]);
    createProject.mockResolvedValue({ id: 'new-proj-xyz' });
    openMoreModal();

    findCreateItem().click();
    await new Promise(r => setTimeout(r, 50));

    expect(createProject).toHaveBeenCalledOnce();
    const content = createProject.mock.calls[0][0];
    expect(content.split('\n')[0]).toBe('Sample Project');
    expect(window.location.hash).toBe('#/project/new-proj-xyz');
  });

  it('appends a number suffix when name collides with existing project', async () => {
    getAllProjects.mockResolvedValue([
      { id: 'p1', content: 'Sample Project\nField1', updatedAt: '2026-01-01' },
    ]);
    createProject.mockResolvedValue({ id: 'new-proj-2' });
    openMoreModal();

    findCreateItem().click();
    await new Promise(r => setTimeout(r, 50));

    const content = createProject.mock.calls[0][0];
    expect(content.split('\n')[0]).toBe('Sample Project 2');
  });

  it('increments past existing numbered projects', async () => {
    getAllProjects.mockResolvedValue([
      { id: 'p1', content: 'Sample Project\nField1', updatedAt: '2026-01-01' },
      { id: 'p2', content: 'Sample Project 2\nField1', updatedAt: '2026-01-02' },
    ]);
    createProject.mockResolvedValue({ id: 'new-proj-3' });
    openMoreModal();

    findCreateItem().click();
    await new Promise(r => setTimeout(r, 50));

    const content = createProject.mock.calls[0][0];
    expect(content.split('\n')[0]).toBe('Sample Project 3');
  });

  it('rapid clicks do not create duplicate projects', async () => {
    // Same race bug Allen reported — rapid taps on the old header button
    // created multiple "Sample Project" entries. The fix must carry over to
    // the new More menu entry point.
    let createdProjects = [];
    getAllProjects.mockImplementation(async () => createdProjects.slice());
    let idCounter = 0;
    createProject.mockImplementation(async (content) => {
      await new Promise(r => setTimeout(r, 20));
      const id = `new-proj-${++idCounter}`;
      createdProjects.push({ id, content, updatedAt: new Date().toISOString() });
      return { id };
    });

    openMoreModal();
    const item = findCreateItem();
    item.click();
    item.click();
    item.click();
    await new Promise(r => setTimeout(r, 100));

    const titles = createProject.mock.calls.map(c => c[0].split('\n')[0]);
    const uniqueTitles = new Set(titles);
    expect(uniqueTitles.size).toBe(titles.length);
    expect(titles.filter(t => t === 'Sample Project').length).toBeLessThanOrEqual(1);
  });

  it('closes the modal after creation completes', async () => {
    getAllProjects.mockResolvedValue([]);
    createProject.mockResolvedValue({ id: 'new-proj-1' });
    openMoreModal();

    findCreateItem().click();
    await new Promise(r => setTimeout(r, 50));

    expect(document.querySelector('.more-modal-backdrop')).toBeNull();
  });
});

describe('Import Template menu item', () => {
  const SCHEMA = {
    title: 'River Survey',
    templateId: 'aquatic',
    fields: [{ key: 'ph', label: 'pH', type: 'number', status: 'required', dwc: 'dynamicProperties', mixs: 'ph' }],
  };

  /**
   * Builds a stand-in for a picked File whose text() returns the given contents.
   *
   * @param {string} text - File contents.
   * @returns {{ name: string, text: () => Promise<string> }} File-like object.
   */
  function fakeFile(text) {
    return { name: 'River_Survey_template.json', text: async () => text };
  }

  /**
   * Opens the modal, taps Import Template, and waits for the async work.
   *
   * @returns {Promise<void>}
   */
  async function tapImport() {
    openMoreModal();
    const items = Array.from(document.querySelectorAll('.more-modal-item'));
    items.find(el => el.textContent.trim() === 'Import Template').click();
    await new Promise(r => setTimeout(r, 50));
  }

  beforeEach(() => {
    createProjectFromSchema.mockResolvedValue({ id: 'imported-1' });
  });

  it('asks for a .json file', async () => {
    pickFile.mockResolvedValue(null);
    await tapImport();
    expect(pickFile).toHaveBeenCalledWith(expect.stringContaining('.json'));
  });

  it('creates a project from the file, keeping field keys, and opens it', async () => {
    pickFile.mockResolvedValue(fakeFile(templateToJSON(SCHEMA)));
    await tapImport();

    expect(createProjectFromSchema).toHaveBeenCalledWith(SCHEMA);
    expect(window.location.hash).toBe('#/project/imported-1');
    expect(showToast).toHaveBeenCalledWith('Template imported');
    expect(document.querySelector('.more-modal-backdrop')).toBeNull();
  });

  it('adds a number to the title when a project with that name exists', async () => {
    getAllProjects.mockResolvedValue([{ id: 'p1', title: 'River Survey', templateId: null, fields: [] }]);
    pickFile.mockResolvedValue(fakeFile(templateToJSON(SCHEMA)));
    await tapImport();

    expect(createProjectFromSchema.mock.calls[0][0].title).toBe('River Survey 2');
  });

  it('shows the file problem as an error toast and creates nothing', async () => {
    pickFile.mockResolvedValue(fakeFile('not json'));
    await tapImport();

    expect(createProjectFromSchema).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/not an eDNALite template/i), 'error');
  });

  it('does nothing when the file picker is cancelled', async () => {
    pickFile.mockResolvedValue(null);
    await tapImport();

    expect(createProjectFromSchema).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe('Back up all data and Restore backup menu items', () => {
  /**
   * Taps a menu item by its exact label.
   *
   * @param {string} label - Menu item text.
   * @returns {void}
   */
  function tapItem(label) {
    [...document.querySelectorAll('.more-modal-item')].find((el) => el.textContent.trim() === label).click();
  }

  it.each([
    ['Back up all data', backUpAllData],
    ['Restore backup', restoreBackup],
  ])('%s closes the menu first, then runs inside the same tap', (label, action) => {
    /** @type {boolean|null} */
    let menuOpenDuringAction = null;
    action.mockImplementation(async () => {
      menuOpenDuringAction = document.querySelector('.more-modal-backdrop') !== null;
    });
    openMoreModal();
    tapItem(label);

    expect(action).toHaveBeenCalledOnce();
    expect(menuOpenDuringAction).toBe(false);
  });
});
