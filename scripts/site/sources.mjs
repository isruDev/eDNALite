// Where each major version of eDNALite is built from: its vN-prod branch if
// one exists, else its newest release tag. See docs/deploy.md.

import { pickMajorTags } from './release-tags.mjs';

/**
 * @typedef {Object} SiteSource
 * @property {number} major - Major version; the site path is /ednalite/v<major>/.
 * @property {'tag'|'branch'} kind - Whether the major is built from a release tag or a vN-prod branch.
 * @property {string} ref - Revision the files are read from: the tag name, or the branch tip's full SHA.
 * @property {string} label - Name shown to people: 'v1.1.0' or 'v2-prod'.
 * @property {string|null} tag - The tag name for a tag source, else null.
 * @property {string|null} refname - The full branch ref for a branch source
 *   ('refs/remotes/origin/v2-prod' or 'refs/heads/v2-prod'), else null.
 * @property {string|null} commit - Short SHA of the branch tip, else null.
 * @property {string|null} date - Committer date of the branch tip (YYYY-MM-DD), else null.
 * @property {string|null} prerelease - Prerelease part of a tag ('rc.1'); null for final tags and branches.
 */

/**
 * @typedef {Object} SourcePick
 * @property {SiteSource[]} sources - One source per major that has one, sorted by major, ascending.
 * @property {number[]} skipped - Majors from 1 up to the highest found major that have neither a branch nor a tag.
 */

const ORIGIN_PREFIX = 'refs/remotes/origin/';
const LOCAL_PREFIX = 'refs/heads/';
const PROD_BRANCH_RE = /^v([1-9]\d*)-prod$/;

/**
 * Reads the major of a vN-prod branch ref.
 *
 * @param {string} refname - Full ref name.
 * @returns {{ major: number, remote: boolean }|null} The major and whether the
 *   ref is origin's; null if the ref is not exactly refs/heads/vN-prod or
 *   refs/remotes/origin/vN-prod.
 */
function parseProdRef(refname) {
  const remote = refname.startsWith(ORIGIN_PREFIX);
  if (!remote && !refname.startsWith(LOCAL_PREFIX)) return null;
  const match = PROD_BRANCH_RE.exec(refname.slice(remote ? ORIGIN_PREFIX.length : LOCAL_PREFIX.length));
  return match ? { major: Number(match[1]), remote } : null;
}

/**
 * Converts a picked release tag into a site source.
 *
 * @param {import('./release-tags.mjs').ReleaseTag} release - Output row of pickMajorTags.
 * @returns {SiteSource} A tag source.
 */
function tagSource(release) {
  return {
    major: release.major, kind: 'tag', ref: release.tag, label: release.tag, tag: release.tag,
    refname: null, commit: null, date: null, prerelease: release.prerelease,
  };
}

/**
 * Converts a vN-prod branch ref into a site source.
 *
 * @param {number} major - The branch's major.
 * @param {import('./git-blobs.mjs').BranchRef} branch - The branch ref row.
 * @returns {SiteSource} A branch source; files are read from the tip's full SHA.
 */
function branchSource(major, branch) {
  return {
    major, kind: 'branch', ref: branch.commit, label: `v${major}-prod`, tag: null,
    refname: branch.refname, commit: branch.shortCommit, date: branch.date, prerelease: null,
  };
}

/**
 * Picks the source each major version is built from.
 *
 * @param {{ tags: string[], branches: import('./git-blobs.mjs').BranchRef[] }} refs -
 *   tags: every tag name; branches: local and origin branch refs (listBranchRefs).
 * @returns {SourcePick} The source per major and the majors that have none.
 * @remarks Per major N: origin/vN-prod, else local vN-prod, else the newest
 * vN.*.* tag (pickMajorTags rules). A branch is production code, so it is
 * never marked as a prerelease. A major below the highest one with no source
 * is reported in skipped, because a deploy without it takes /ednalite/vN/ offline.
 * @example
 * pickSources({ tags: ['v1.1.0'], branches: [{ refname: 'refs/remotes/origin/v2-prod', commit: 'a...', shortCommit: 'a1b2c3d', date: '2026-12-03' }] });
 * // { sources: [{ major: 1, kind: 'tag', ... }, { major: 2, kind: 'branch', ... }], skipped: [] }
 */
export function pickSources({ tags, branches }) {
  /** @type {Map<number, SiteSource>} */
  const byMajor = new Map(pickMajorTags(tags).map((release) => [release.major, tagSource(release)]));
  /** @type {Set<number>} */
  const fromOrigin = new Set();
  for (const branch of branches) {
    const parsed = parseProdRef(branch.refname);
    if (!parsed || (!parsed.remote && fromOrigin.has(parsed.major))) continue;
    byMajor.set(parsed.major, branchSource(parsed.major, branch));
    if (parsed.remote) fromOrigin.add(parsed.major);
  }
  const sources = [...byMajor.values()].sort((a, b) => a.major - b.major);
  const highest = sources.length > 0 ? sources[sources.length - 1].major : 0;
  const skipped = [];
  for (let major = 1; major < highest; major += 1) {
    if (!byMajor.has(major)) skipped.push(major);
  }
  return { sources, skipped };
}

/**
 * Describes where one major was built from, for the build log.
 *
 * @param {SiteSource} source - A picked source.
 * @returns {string} For example '/ednalite/v1/ <- tag v1.1.0' or
 *   '/ednalite/v2/ <- branch origin/v2-prod a1b2c3d (2026-12-03)'.
 * @example
 * describeSource(pickSources({ tags: ['v1.1.0'], branches: [] }).sources[0]); // '/ednalite/v1/ <- tag v1.1.0'
 */
export function describeSource(source) {
  const path = `/ednalite/v${source.major}/`;
  if (source.kind === 'tag') return `${path} <- tag ${source.label}`;
  const branch = source.refname.replace(/^refs\/remotes\//, '').replace(/^refs\/heads\//, '');
  return `${path} <- branch ${branch} ${source.commit} (${source.date})`;
}

/**
 * Describes a major the build skipped, for the build log.
 *
 * @param {number} major - The skipped major.
 * @returns {string} What is missing and how to fix it.
 * @example
 * describeSkipped(1); // 'v1: skipped, no v1-prod branch and no v1.*.* tag. ...'
 */
export function describeSkipped(major) {
  return `v${major}: skipped, no v${major}-prod branch and no v${major}.*.* tag. `
    + `Run "git fetch --tags origin", or push the tag first; a deploy without it takes /ednalite/v${major}/ offline.`;
}
