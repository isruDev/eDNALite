// Generated files at the top of the eDNALite site: the version index page,
// versions.json (read by apps to spot a newer major) and Cloudflare _headers.

import { latestMajor } from './release-tags.mjs';

/** Cloudflare static assets accept at most this many _headers rules. */
const MAX_HEADER_RULES = 100;

/**
 * Escapes text for safe use in HTML content and attribute values.
 *
 * @param {string} text - Raw text.
 * @returns {string} Text with &, <, >, " and ' replaced by entities.
 */
function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

/**
 * Renders /ednalite/versions.json.
 *
 * @param {import('./sources.mjs').SiteSource[]} majors - Output of pickSources (non-empty).
 * @returns {string} JSON text: { latest, versions, tags, branches, prerelease },
 *   newline-terminated. tags lists tag-built majors; branches lists
 *   branch-built majors as { branch, commit, date }.
 * @example
 * renderVersionsJson(pickSources({ tags: ['v1.1.0', 'v2.0.0'], branches: [] }).sources);
 * // {"latest":2,"versions":[1,2],"tags":{"1":"v1.1.0","2":"v2.0.0"},"branches":{},"prerelease":[]}
 */
export function renderVersionsJson(majors) {
  const data = {
    latest: latestMajor(majors),
    versions: majors.map((s) => s.major),
    tags: Object.fromEntries(majors.filter((s) => s.kind === 'tag').map((s) => [String(s.major), s.label])),
    branches: Object.fromEntries(majors.filter((s) => s.kind === 'branch')
      .map((s) => [String(s.major), { branch: s.label, commit: s.commit, date: s.date }])),
    prerelease: majors.filter((s) => s.prerelease !== null).map((s) => s.major),
  };
  return `${JSON.stringify(data, null, 2)}\n`;
}

/**
 * Renders one row of the version list.
 *
 * @param {import('./sources.mjs').SiteSource} source - The major's tag or branch.
 * @param {number} latest - The default major.
 * @returns {string} An <li> element; a branch-built major shows 'vN-prod <short SHA>, <date>'.
 */
function versionRow(source, latest) {
  const badges = [
    source.major === latest ? '<span class="badge">newest</span>' : '',
    source.prerelease !== null ? '<span class="badge preview">preview</span>' : '',
  ].join('');
  const origin = source.kind === 'branch' ? `${source.label} ${source.commit}, ${source.date}` : source.label;
  return `      <li><a href="v${source.major}/">eDNALite ${source.major}</a>`
    + ` <span class="tag">${escapeHtml(origin)}</span>${badges}</li>`;
}

/**
 * Renders /ednalite/index.html: one big button for the default major and a list of all majors.
 *
 * @param {import('./sources.mjs').SiteSource[]} majors - Output of pickSources (non-empty).
 * @returns {string} A complete HTML document with light and dark themes.
 * @remarks Links are relative ('v2/'), so the page works under any path that
 * ends in /ednalite/. No script, no service worker: this page must never
 * claim a scope above the per-version apps.
 * @example
 * renderIndexHtml(pickSources({ tags: ['v1.1.0', 'v2.0.0'], branches: [] }).sources); // contains <a class="open" href="v2/">
 */
export function renderIndexHtml(majors) {
  const latest = latestMajor(majors);
  const rows = [...majors].reverse().map((t) => versionRow(t, latest)).join('\n');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>eDNALite</title>
  <style>
    :root { --bg: #ffffff; --surface: #f5f7fa; --text: #1a1a1a; --muted: #555e6b; --border: #dde1e7;
      --primary: #1a5632; --primary-hover: #0f3d22; --on-primary: #ffffff; --link: #1a5632; --warn: #b84300; }
    @media (prefers-color-scheme: dark) {
      :root { --bg: #141422; --surface: #1e1e2e; --text: #f0f0f8; --muted: #b0b0c0; --border: #3a3a50;
        --primary: #2a8449; --primary-hover: #1a5632; --on-primary: #ffffff; --link: #4eba6f; --warn: #ff9800; }
    }
    * { box-sizing: border-box; }
    body { margin: 0; background: var(--bg); color: var(--text);
      font: 16px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
    main { max-width: 32rem; margin: 0 auto; padding: 12px 16px; }
    h1 { font-size: 1.4rem; margin: 0 0 2px; }
    h2 { font-size: 0.95rem; margin: 14px 0 4px; color: var(--muted); }
    p { margin: 0 0 8px; }
    .lede { color: var(--muted); }
    .open { display: block; padding: 14px 16px; border-radius: 8px; background: var(--primary);
      color: var(--on-primary); font-size: 1.25rem; font-weight: 600; text-decoration: none; text-align: center; }
    .open:hover, .open:focus-visible { background: var(--primary-hover); }
    ul { list-style: none; margin: 0; padding: 0; border: 1px solid var(--border); border-radius: 6px; background: var(--surface); }
    li { padding: 8px 10px; border-top: 1px solid var(--border); }
    li:first-child { border-top: 0; }
    a { color: var(--link); }
    .tag { color: var(--muted); font-size: 0.85rem; }
    .badge { margin-left: 6px; font-size: 0.75rem; padding: 1px 6px; border: 1px solid var(--border); border-radius: 4px; }
    .preview { color: var(--warn); }
    .note { margin-top: 10px; font-size: 0.9rem; color: var(--muted); }
  </style>
</head>
<body>
  <main>
    <h1>eDNALite</h1>
    <p class="lede">Offline field app for logging eDNA sample metadata.</p>
    <a class="open" href="v${latest}/">Open eDNALite ${latest}</a>
    <h2>All versions</h2>
    <ul>
${rows}
    </ul>
    <p class="note">Each version installs as its own app and keeps its own data on this device.
      Older versions stay here unchanged.
      <a href="https://github.com/isruDev/eDNALite">Source code</a></p>
  </main>
</body>
</html>
`;
}

/**
 * Renders the Cloudflare _headers file for the whole asset tree.
 *
 * @param {import('./sources.mjs').SiteSource[]} majors - Output of pickSources.
 * @returns {string} _headers text with one no-cache rule per path that must always be revalidated.
 * @throws {Error} If the rules would exceed Cloudflare's limit of 100.
 * @remarks sw.js must never be served stale (a stale sw.js hides a hotfix).
 * Index pages and versions.json change on every release. Paths are listed
 * literally per major instead of with a splat, so the rule set does not depend
 * on splat placement support.
 */
export function renderHeaders(majors) {
  const paths = [
    '/ednalite/', '/ednalite/index.html', '/ednalite/versions.json',
    ...majors.flatMap((t) => [`/ednalite/v${t.major}/`, `/ednalite/v${t.major}/index.html`, `/ednalite/v${t.major}/sw.js`]),
  ];
  if (paths.length > MAX_HEADER_RULES) {
    throw new Error(`_headers would have ${paths.length} rules; Cloudflare allows ${MAX_HEADER_RULES}. Switch to splat rules.`);
  }
  const rules = paths.map((path) => `${path}\n  Cache-Control: no-cache\n`).join('');
  return `# Generated by scripts/build-site.mjs. Do not edit.\n${rules}`;
}
