// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { renderVersionsJson, renderIndexHtml, renderHeaders } from '../../scripts/site/render.mjs';
import { pickMajorTags } from '../../scripts/site/release-tags.mjs';

const MAJORS = pickMajorTags(['v1.1.0', 'v2.0.0', 'v3.0.0-rc.1']);

describe('renderVersionsJson', () => {
  it('lists majors, the latest final major and each tag', () => {
    expect(JSON.parse(renderVersionsJson(MAJORS))).toEqual({
      latest: 2,
      versions: [1, 2, 3],
      tags: { 1: 'v1.1.0', 2: 'v2.0.0', 3: 'v3.0.0-rc.1' },
      prerelease: [3],
    });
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
