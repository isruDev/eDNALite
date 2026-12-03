import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bumpCacheName } from '../scripts/cache-name.mjs';

describe('bumpCacheName (npm run hotfix)', () => {
  it('bumps ednalite-m1-N by one and changes nothing else', () => {
    const source = "// head\nconst CACHE_NAME = 'ednalite-m1-1';\nconst X = 1;\n";
    const result = bumpCacheName(source);
    expect(result.from).toBe('ednalite-m1-1');
    expect(result.to).toBe('ednalite-m1-2');
    expect(result.source).toBe("// head\nconst CACHE_NAME = 'ednalite-m1-2';\nconst X = 1;\n");
  });

  it('handles multi-digit numbers', () => {
    expect(bumpCacheName("const CACHE_NAME = 'ednalite-m1-19';").to).toBe('ednalite-m1-20');
  });

  it('refuses the github.io cache name ednalite-vN', () => {
    expect(() => bumpCacheName("const CACHE_NAME = 'ednalite-v32';")).toThrow(/ednalite-m1-N/);
  });

  it('matches the real sw.js', () => {
    const sw = readFileSync(join(process.cwd(), 'sw.js'), 'utf8');
    expect(() => bumpCacheName(sw)).not.toThrow();
  });
});
