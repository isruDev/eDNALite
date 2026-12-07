// tests/views/about.test.js
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../js/ui.js', () => ({
  showView: vi.fn(),
  clearElement: vi.fn((el) => { el.innerHTML = ''; }),
  createElement: vi.fn((tag, attrs, text) => {
    const el = document.createElement(tag);
    if (attrs) Object.entries(attrs).forEach(([k, v]) => {
      if (k === 'className') el.className = v;
      else if (k === 'textContent') el.textContent = v;
      else el.setAttribute(k, v);
    });
    if (typeof text === 'string') el.textContent = text;
    return el;
  }),
}));

vi.mock('../../js/app.js', () => ({
  navigate: vi.fn(),
}));

import { showView, clearElement } from '../../js/ui.js';
import { navigate } from '../../js/app.js';
import { renderAbout } from '../../js/views/about.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Reads a file from the repository root as UTF-8 text.
 *
 * @param {string} name - Path relative to the repository root.
 * @returns {string} The file contents.
 */
function readRepoFile(name) {
  return readFileSync(join(__dirname, '..', '..', name), 'utf8');
}

beforeEach(() => {
  document.body.innerHTML = `
    <div class="view" data-view="about">
      <button class="btn-back">Back</button>
      <div id="about-content"></div>
    </div>
  `;
  vi.clearAllMocks();
});

describe('renderAbout', () => {
  it('calls showView with "about"', async () => {
    await renderAbout();
    expect(showView).toHaveBeenCalledWith('about');
  });

  it('renders the app name eDNALite', async () => {
    await renderAbout();
    expect(document.getElementById('about-content').textContent).toContain('eDNALite');
  });

  it('renders a version string', async () => {
    await renderAbout();
    const content = document.getElementById('about-content').textContent;
    expect(content).toMatch(/\d+\.\d+\.\d+/);
  });

  it('shows the package.json version, and that version is 2.0.0', async () => {
    const pkg = JSON.parse(readRepoFile('package.json'));
    await renderAbout();
    const content = document.getElementById('about-content').textContent;
    expect(pkg.version).toBe('2.0.0');
    expect(content).toContain(`Version ${pkg.version}`);
  });

  it('CITATION.cff and .zenodo.json carry the package.json version', async () => {
    const read = readRepoFile;
    const { version } = JSON.parse(read('package.json'));
    expect(read('CITATION.cff')).toMatch(new RegExp(`^version: "${version}"$`, 'm'));
    expect(JSON.parse(read('.zenodo.json')).version).toBe(version);
  });

  it('renders the description text', async () => {
    await renderAbout();
    const content = document.getElementById('about-content').textContent;
    expect(content).toContain('environmental DNA');
  });

  it('renders a link to the GitHub repository', async () => {
    await renderAbout();
    const link = document.querySelector('#about-content a');
    expect(link).not.toBeNull();
    expect(link.getAttribute('href')).toBe('https://github.com/isruDev/eDNALite');
  });

  it('back button navigates to home', async () => {
    await renderAbout();
    document.querySelector('.btn-back').click();
    expect(navigate).toHaveBeenCalledWith('#/');
  });
});
