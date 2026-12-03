// Release tags: which tag each major version of eDNALite is built from.

/**
 * @typedef {Object} ReleaseTag
 * @property {string} tag - The git tag, for example 'v2.0.1' or 'v2.0.0-rc.1'.
 * @property {number} major - Major version; the site path is /ednalite/v<major>/.
 * @property {number} minor - Minor version.
 * @property {number} patch - Patch version.
 * @property {string|null} prerelease - Prerelease part ('rc.1'), or null for a final release.
 */

const RELEASE_TAG_RE = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

/**
 * Parses a release tag of the form vMAJOR.MINOR.PATCH with an optional -prerelease.
 *
 * @param {string} tag - A git tag name.
 * @returns {ReleaseTag|null} The parsed tag, or null if the name is not a release tag.
 * @remarks Build metadata (+build) and leading zeros are rejected, so every
 * release tag has exactly one spelling.
 * @example
 * parseReleaseTag('v2.0.0-rc.1'); // { tag: 'v2.0.0-rc.1', major: 2, minor: 0, patch: 0, prerelease: 'rc.1' }
 */
export function parseReleaseTag(tag) {
  const match = RELEASE_TAG_RE.exec(tag);
  if (!match) return null;
  return {
    tag,
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ?? null,
  };
}

/**
 * Compares two prerelease strings by semver rules.
 *
 * @param {string} a - Prerelease part, for example 'rc.10'.
 * @param {string} b - Prerelease part, for example 'rc.9'.
 * @returns {number} Negative if a is older, positive if a is newer, 0 if equal.
 * @remarks Numeric identifiers compare as numbers and rank below text
 * identifiers; a shorter list ranks below a longer one with the same start.
 */
function comparePrerelease(a, b) {
  const left = a.split('.');
  const right = b.split('.');
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    if (left[i] === undefined) return -1;
    if (right[i] === undefined) return 1;
    const leftNum = /^\d+$/.test(left[i]);
    const rightNum = /^\d+$/.test(right[i]);
    if (leftNum && rightNum) {
      const diff = Number(left[i]) - Number(right[i]);
      if (diff !== 0) return diff;
    } else if (leftNum !== rightNum) {
      return leftNum ? -1 : 1;
    } else if (left[i] !== right[i]) {
      return left[i] < right[i] ? -1 : 1;
    }
  }
  return 0;
}

/**
 * Compares two release tags by semver precedence.
 *
 * @param {ReleaseTag} a - First tag.
 * @param {ReleaseTag} b - Second tag.
 * @returns {number} Negative if a is older, positive if a is newer, 0 if equal.
 */
function compareReleaseTags(a, b) {
  const core = (a.major - b.major) || (a.minor - b.minor) || (a.patch - b.patch);
  if (core !== 0) return core;
  if (a.prerelease === b.prerelease) return 0;
  if (a.prerelease === null) return 1;
  if (b.prerelease === null) return -1;
  return comparePrerelease(a.prerelease, b.prerelease);
}

/**
 * Picks the tag each major version is built from.
 *
 * @param {string[]} tags - Every tag name in the repository; non-release tags are ignored.
 * @returns {ReleaseTag[]} One entry per major, sorted by major, ascending.
 * @remarks Per major: the newest final release. A prerelease is used only
 * while its major has no final release, so an rc can preview a new major but
 * never replaces a released one.
 * @example
 * pickMajorTags(['v1.0.0', 'v1.1.0', 'v2.0.0-rc.1']).map((t) => t.tag); // ['v1.1.0', 'v2.0.0-rc.1']
 */
export function pickMajorTags(tags) {
  /** @type {Map<number, ReleaseTag[]>} */
  const byMajor = new Map();
  for (const parsed of tags.map(parseReleaseTag)) {
    if (!parsed) continue;
    byMajor.set(parsed.major, [...(byMajor.get(parsed.major) ?? []), parsed]);
  }
  return [...byMajor.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, list]) => {
      const finals = list.filter((t) => t.prerelease === null);
      const pool = finals.length > 0 ? finals : list;
      return pool.reduce((best, t) => (compareReleaseTags(t, best) > 0 ? t : best));
    });
}

/**
 * Returns the major the version index opens by default.
 *
 * @param {{ major: number, prerelease: string|null }[]} majors - Output of
 *   pickMajorTags or pickSources (non-empty). Branch sources count as final.
 * @returns {number} The highest major with a final release, or the highest
 *   major if every major is a prerelease.
 * @example
 * latestMajor(pickMajorTags(['v1.1.0', 'v2.0.0-rc.1'])); // 1
 */
export function latestMajor(majors) {
  const finals = majors.filter((t) => t.prerelease === null);
  const pool = finals.length > 0 ? finals : majors;
  return Math.max(...pool.map((t) => t.major));
}
