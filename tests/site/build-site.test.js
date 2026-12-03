// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { buildSite } from '../../scripts/site/build.mjs';

/**
 * Runs git in a directory with a fixed test identity.
 *
 * @param {string} cwd - Repository directory.
 * @param {string[]} args - git arguments.
 * @returns {string} git's standard output.
 */
function git(cwd, args) {
  return execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args], {
    cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  });
}

/**
 * Writes files into the repo, commits them and tags the commit.
 *
 * @param {string} repo - Repository directory.
 * @param {Record<string, string>} files - Repo-relative path to file content.
 * @param {string} tag - Tag to create on the new commit.
 * @returns {void}
 */
function commitAndTag(repo, files, tag) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), content);
  }
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '-m', tag]);
  git(repo, ['tag', tag]);
}

/**
 * Returns a minimal sw.js that precaches the given paths.
 *
 * @param {string} cacheName - CACHE_NAME value.
 * @param {string[]} paths - PRECACHE_ASSETS entries.
 * @returns {string} sw.js source.
 */
function sw(cacheName, paths) {
  return `const CACHE_NAME = '${cacheName}';\nconst PRECACHE_ASSETS = [\n${paths.map((p) => `  '${p}',`).join('\n')}\n];\n`;
}

describe('buildSite', () => {
  /** @type {string} */
  let root;
  /** @type {string} */
  let repo;

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'build-site-test-'));
    repo = join(root, 'repo');
    mkdirSync(repo);
    git(repo, ['init', '-q', '-b', 'main']);
    // Local checkouts on Windows convert line endings; the build must not.
    git(repo, ['config', 'core.autocrlf', 'true']);
    commitAndTag(repo, {
      'sw.js': sw('ednalite-m1-1', ['./', './index.html', './js/a.js']),
      'index.html': 'v1.0\n', 'js/a.js': 'a1\n', 'tests/a.test.js': 'test\n',
    }, 'v1.0.0');
    commitAndTag(repo, { 'index.html': 'v1.1\nline2\n', 'js/a.js': 'a1.1\n' }, 'v1.1.0');
    commitAndTag(repo, {
      'sw.js': sw('ednalite-v35', ['./', './index.html', './js/b.js', './lib/x.wasm']),
      'js/b.js': 'b2\n', 'lib/x.wasm': '\u0000asm', 'index.html': 'v2\n',
    }, 'v2.0.0');
    git(repo, ['tag', 'not-a-release']);
  });

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('builds each major from its newest tag with only sw.js and precached files', () => {
    const out = join(root, 'dist-a');
    const result = buildSite({ repoDir: repo, outDir: out });
    expect(result.majors.map((m) => m.tag)).toEqual(['v1.1.0', 'v2.0.0']);

    const v1 = join(out, 'ednalite', 'v1');
    expect(readFileSync(join(v1, 'index.html'), 'utf8')).toBe('v1.1\nline2\n');
    expect(readFileSync(join(v1, 'js/a.js'), 'utf8')).toBe('a1.1\n');
    expect(readFileSync(join(v1, 'sw.js'), 'utf8')).toContain('ednalite-m1-1');
    expect(existsSync(join(v1, 'tests/a.test.js'))).toBe(false);
    expect(existsSync(join(v1, 'js/b.js'))).toBe(false);

    const v2 = join(out, 'ednalite', 'v2');
    expect(readFileSync(join(v2, 'lib/x.wasm'))).toEqual(Buffer.from('\u0000asm'));
    expect(readFileSync(join(v2, 'sw.js'), 'utf8')).toContain('ednalite-v35');
  });

  it('writes the version index, versions.json and _headers', () => {
    const out = join(root, 'dist-b');
    buildSite({ repoDir: repo, outDir: out });
    expect(JSON.parse(readFileSync(join(out, 'ednalite', 'versions.json'), 'utf8')).latest).toBe(2);
    expect(readFileSync(join(out, 'ednalite', 'index.html'), 'utf8')).toContain('href="v2/"');
    expect(readFileSync(join(out, '_headers'), 'utf8')).toContain('/ednalite/v1/sw.js');
  });

  it('removes files left over from an earlier build', () => {
    const out = join(root, 'dist-c');
    mkdirSync(join(out, 'ednalite', 'v9'), { recursive: true });
    writeFileSync(join(out, 'ednalite', 'v9', 'stale.js'), 'old');
    buildSite({ repoDir: repo, outDir: out });
    expect(existsSync(join(out, 'ednalite', 'v9'))).toBe(false);
  });

  it('fails, naming the tag and the path, when a precached file is missing', () => {
    const broken = join(root, 'broken');
    mkdirSync(broken);
    git(broken, ['init', '-q', '-b', 'main']);
    commitAndTag(broken, { 'sw.js': sw('x-1', ['./', './missing.js']), 'index.html': 'i\n' }, 'v1.0.0');
    expect(() => buildSite({ repoDir: broken, outDir: join(root, 'dist-d') })).toThrow(/v1\.0\.0.*missing\.js/);
  });

  it('fails when the repository has no release tags', () => {
    const empty = join(root, 'empty');
    mkdirSync(empty);
    git(empty, ['init', '-q', '-b', 'main']);
    commitAndTag(empty, { 'sw.js': sw('x-1', ['./']), 'index.html': 'i\n' }, 'release');
    expect(() => buildSite({ repoDir: empty, outDir: join(root, 'dist-e') })).toThrow(/no release tags/i);
  });
});
