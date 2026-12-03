// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { pickSources, describeSource, describeSkipped } from '../../scripts/site/sources.mjs';

/**
 * Returns a branch ref row as listBranchRefs reports it.
 *
 * @param {string} refname - Full ref name, for example 'refs/remotes/origin/v2-prod'.
 * @param {string} commit - Full commit SHA (any 40-char text in tests).
 * @returns {import('../../scripts/site/git-blobs.mjs').BranchRef} The ref row.
 */
function ref(refname, commit) {
  return { refname, commit, shortCommit: commit.slice(0, 7), date: '2026-12-03' };
}

const ORIGIN_V2 = ref('refs/remotes/origin/v2-prod', 'a'.repeat(40));
const LOCAL_V2 = ref('refs/heads/v2-prod', 'b'.repeat(40));

describe('pickSources', () => {
  it('builds a major from its vN-prod branch, not its tag', () => {
    const { sources } = pickSources({ tags: ['v1.1.0', 'v2.0.0'], branches: [ORIGIN_V2] });
    expect(sources.map((s) => [s.major, s.kind, s.label])).toEqual([[1, 'tag', 'v1.1.0'], [2, 'branch', 'v2-prod']]);
    expect(sources[1]).toMatchObject({
      ref: 'a'.repeat(40), refname: 'refs/remotes/origin/v2-prod', commit: 'aaaaaaa', date: '2026-12-03', prerelease: null,
    });
  });

  it('prefers origin/vN-prod over a local vN-prod', () => {
    const { sources } = pickSources({ tags: [], branches: [LOCAL_V2, ORIGIN_V2] });
    expect(sources).toHaveLength(1);
    expect(sources[0].refname).toBe('refs/remotes/origin/v2-prod');
  });

  it('uses a local vN-prod when origin has none', () => {
    const { sources } = pickSources({ tags: ['v1.1.0'], branches: [LOCAL_V2] });
    expect(sources[1]).toMatchObject({ kind: 'branch', refname: 'refs/heads/v2-prod', commit: 'bbbbbbb' });
  });

  it('falls back to the newest vN.*.* tag when a major has no vN-prod branch', () => {
    const { sources } = pickSources({ tags: ['v1.0.0', 'v1.1.0', 'v2.0.0-rc.1'], branches: [] });
    expect(sources.map((s) => [s.kind, s.ref, s.prerelease])).toEqual([['tag', 'v1.1.0', null], ['tag', 'v2.0.0-rc.1', 'rc.1']]);
  });

  it('skips a major with neither a branch nor a tag and reports it', () => {
    const v3 = ref('refs/remotes/origin/v3-prod', 'c'.repeat(40));
    const { sources, skipped } = pickSources({ tags: ['v1.1.0'], branches: [v3] });
    expect(sources.map((s) => s.major)).toEqual([1, 3]);
    expect(skipped).toEqual([2]);
  });

  it('reports a missing v1 when only v2-prod exists (tag v1.x.y not fetched)', () => {
    expect(pickSources({ tags: [], branches: [ORIGIN_V2] }).skipped).toEqual([1]);
  });

  it('ignores branches that are not exactly vN-prod or not on origin or local heads', () => {
    const { sources } = pickSources({
      tags: [],
      branches: [
        ref('refs/heads/v2-prod-old', 'd'.repeat(40)),
        ref('refs/heads/feature/v2-prod', 'd'.repeat(40)),
        ref('refs/remotes/fork/v2-prod', 'd'.repeat(40)),
        ref('refs/heads/v02-prod', 'd'.repeat(40)),
      ],
    });
    expect(sources).toEqual([]);
  });
});

describe('describeSource and describeSkipped', () => {
  it('names the tag, or the branch ref with its short SHA and date', () => {
    const { sources } = pickSources({ tags: ['v1.1.0'], branches: [ORIGIN_V2] });
    expect(describeSource(sources[0])).toBe('/ednalite/v1/ <- tag v1.1.0');
    expect(describeSource(sources[1])).toBe('/ednalite/v2/ <- branch origin/v2-prod aaaaaaa (2026-12-03)');
  });

  it('explains a skipped major and how to fix it', () => {
    expect(describeSkipped(1)).toMatch(/v1.*skipped.*v1-prod.*v1\.\*\.\*.*git fetch/i);
  });
});
