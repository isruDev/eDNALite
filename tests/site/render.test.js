// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { renderVersionsJson, renderIndexHtml, renderHeaders } from '../../scripts/site/render.mjs';
import { pickSources } from '../../scripts/site/sources.mjs';

const MAJORS = pickSources({ tags: ['v1.1.0', 'v2.0.0', 'v3.0.0-rc.1'], branches: [] }).sources;
const WITH_BRANCH = pickSources({
  tags: ['v1.1.0', 'v2.0.0'],
  branches: [{ refname: 'refs/remotes/origin/v2-prod', commit: 'f'.repeat(40), shortCommit: 'fffffff', date: '2026-12-03' }],
}).sources;

describe('renderVersionsJson', () => {
  it('lists majors, the latest final major and each tag', () => {
    expect(JSON.parse(renderVersionsJson(MAJORS))).toEqual({
      latest: 2,
      versions: [1, 2, 3],
      tags: { 1: 'v1.1.0', 2: 'v2.0.0', 3: 'v3.0.0-rc.1' },
      branches: {},
      prerelease: [3],
    });
  });

  it('lists a branch-built major under branches with its short SHA and date', () => {
    expect(JSON.parse(renderVersionsJson(WITH_BRANCH))).toEqual({
      latest: 2,
      versions: [1, 2],
      tags: { 1: 'v1.1.0' },
      branches: { 2: { branch: 'v2-prod', commit: 'fffffff', date: '2026-12-03' } },
      prerelease: [],
    });
  });
});

describe('renderIndexHtml with a branch-built major', () => {
  it('shows the branch, short SHA and date, and opens it as newest', () => {
    const html = renderIndexHtml(WITH_BRANCH);
    expect(html).toMatch(/<a class="open" href="v2\/">Open eDNALite 2<\/a>/);
    expect(html).toMatch(/href="v2\/">eDNALite 2<\/a> <span class="tag">v2-prod fffffff, 2026-12-03<\/span>/);
    expect(html).toMatch(/href="v1\/">eDNALite 1<\/a> <span class="tag">v1\.1\.0<\/span>/);
  });
});

describe('renderIndexHtml', () => {
  const html = renderIndexHtml(MAJORS);

  it('has one big button for the latest major', () => {
    expect(html).toMatch(/<a class="open" href="v2\/">Open eDNALite 2<\/a>/);
    expect(html.match(/class="open"/g)).toHaveLength(1);
  });

  it('links every major, newest first, and marks previews', () => {
    const order = ['href="v3/"', 'href="v1/"'].map((s) => html.lastIndexOf(s));
    expect(order[0]).toBeLessThan(order[1]);
    expect(html).toContain('v3.0.0-rc.1');
    expect(html).toMatch(/preview/i);
  });

  it('covers light and dark themes', () => {
    expect(html).toContain('prefers-color-scheme: dark');
    expect(html).toContain('<meta name="color-scheme" content="light dark">');
  });

  it('links the eDNALite source repository', () => {
    expect(html).toContain('href="https://github.com/isruDev/eDNALite"');
  });
});

describe('renderHeaders', () => {
  const headers = renderHeaders(MAJORS);

  it('marks every sw.js, index and versions.json no-cache', () => {
    for (const path of [
      '/ednalite/', '/ednalite/index.html', '/ednalite/versions.json',
      '/ednalite/v1/sw.js', '/ednalite/v1/', '/ednalite/v1/index.html', '/ednalite/v3/sw.js',
    ]) {
      expect(headers).toContain(`${path}\n  Cache-Control: no-cache\n`);
    }
  });

  it('stays under the Cloudflare limit of 100 rules', () => {
    const rules = headers.split('\n').filter((line) => line.startsWith('/'));
    expect(rules.length).toBeLessThanOrEqual(100);
  });
});
