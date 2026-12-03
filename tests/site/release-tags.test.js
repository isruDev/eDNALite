// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { parseReleaseTag, pickMajorTags, latestMajor } from '../../scripts/site/release-tags.mjs';

describe('parseReleaseTag', () => {
  it('parses a final release tag', () => {
    expect(parseReleaseTag('v1.2.3')).toEqual({ tag: 'v1.2.3', major: 1, minor: 2, patch: 3, prerelease: null });
  });

  it('parses a prerelease tag', () => {
    expect(parseReleaseTag('v2.0.0-rc.1')).toMatchObject({ major: 2, prerelease: 'rc.1' });
  });

  it('rejects tags that are not vMAJOR.MINOR.PATCH', () => {
    for (const tag of ['release', 'v1.2', '1.2.3', 'v1.2.3.4', 'v01.2.3', 'v1.2.3-', 'v1.2.3+build']) {
      expect(parseReleaseTag(tag)).toBeNull();
    }
  });
});

describe('pickMajorTags', () => {
  it('takes the newest tag of each major, comparing numbers not text', () => {
    const picked = pickMajorTags(['v1.0.0', 'v1.9.0', 'v1.10.0', 'release', 'v2.0.0']);
    expect(picked.map((t) => t.tag)).toEqual(['v1.10.0', 'v2.0.0']);
  });

  it('never lets a prerelease replace a final release of the same major', () => {
    const picked = pickMajorTags(['v2.0.0-rc.2', 'v2.0.0', 'v2.1.0-rc.1']);
    expect(picked.map((t) => t.tag)).toEqual(['v2.0.0']);
  });

  it('uses the newest prerelease when a major has no final release yet', () => {
    const picked = pickMajorTags(['v1.1.0', 'v2.0.0-rc.9', 'v2.0.0-rc.10', 'v2.0.0-beta.1']);
    expect(picked.map((t) => t.tag)).toEqual(['v1.1.0', 'v2.0.0-rc.10']);
  });

  it('returns an empty list when there are no release tags', () => {
    expect(pickMajorTags(['release', 'docs'])).toEqual([]);
  });
});

describe('latestMajor', () => {
  it('is the highest major with a final release', () => {
    expect(latestMajor(pickMajorTags(['v1.1.0', 'v2.0.0-rc.1']))).toBe(1);
    expect(latestMajor(pickMajorTags(['v1.1.0', 'v2.0.0']))).toBe(2);
  });

  it('falls back to the highest major when every major is a prerelease', () => {
    expect(latestMajor(pickMajorTags(['v1.0.0-rc.1', 'v2.0.0-rc.1']))).toBe(2);
  });
});
