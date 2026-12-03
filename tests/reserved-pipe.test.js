import { describe, it, expect } from 'vitest';
import {
  RESERVED_PIPE_CHARS, PIPE_REPLACEMENT, sanitizePipes, sanitizeDeep, hasReservedPipe,
} from '../js/reserved-pipe.js';

describe('reserved pipe characters', () => {
  it('reserves ASCII "|" (U+007C) and full-width "｜" (U+FF5C), replaced by "/"', () => {
    expect(RESERVED_PIPE_CHARS).toEqual(['|', '｜']);
    expect(PIPE_REPLACEMENT).toBe('/');
  });
});

describe('sanitizePipes', () => {
  it('replaces both pipe characters with "/"', () => {
    expect(sanitizePipes('a|b')).toBe('a/b');
    expect(sanitizePipes('a｜b')).toBe('a/b');
  });

  it('replaces every occurrence', () => {
    expect(sanitizePipes('||x｜｜y|')).toBe('//x//y/');
  });

  it('keeps every other character, including look-alikes', () => {
    const others = 'a/b\\c;d,e ¦ ǀ ∣ │ ❘ 1 l I';
    expect(sanitizePipes(others)).toBe(others);
  });

  it('keeps the length, so a caret index stays valid', () => {
    const text = 'x|y｜z';
    expect(sanitizePipes(text)).toHaveLength(text.length);
  });

  it('returns the empty string unchanged', () => {
    expect(sanitizePipes('')).toBe('');
  });

  it('returns non-strings unchanged', () => {
    expect(sanitizePipes(5)).toBe(5);
    expect(sanitizePipes(null)).toBe(null);
    expect(sanitizePipes(undefined)).toBe(undefined);
    expect(sanitizePipes(true)).toBe(true);
  });
});

describe('hasReservedPipe', () => {
  it('is true only for strings holding a reserved character', () => {
    expect(hasReservedPipe('a|b')).toBe(true);
    expect(hasReservedPipe('a｜b')).toBe(true);
    expect(hasReservedPipe('a/b')).toBe(false);
    expect(hasReservedPipe(7)).toBe(false);
  });
});

describe('sanitizeDeep', () => {
  it('sanitizes strings in nested objects and arrays, keys included', () => {
    const input = {
      title: 'Lake | 2026',
      fields: [{ key: 'k|1', label: 'Depth ｜ m', options: ['a|b', 'c'] }],
      metadata: { 'odd|key': 'v|w', n: 3, ok: true, none: null },
    };
    expect(sanitizeDeep(input)).toEqual({
      title: 'Lake / 2026',
      fields: [{ key: 'k/1', label: 'Depth / m', options: ['a/b', 'c'] }],
      metadata: { 'odd/key': 'v/w', n: 3, ok: true, none: null },
    });
  });

  it('does not change the input', () => {
    const input = { a: ['x|y'] };
    sanitizeDeep(input);
    expect(input).toEqual({ a: ['x|y'] });
  });

  it('returns numbers, booleans, null, and undefined unchanged', () => {
    expect(sanitizeDeep(1.5)).toBe(1.5);
    expect(sanitizeDeep(false)).toBe(false);
    expect(sanitizeDeep(null)).toBe(null);
    expect(sanitizeDeep(undefined)).toBe(undefined);
  });

  it('keeps non-plain objects (Blob, Date) as they are', () => {
    const date = new Date(0);
    const blob = new Blob(['a|b']);
    const out = sanitizeDeep({ date, blob });
    expect(out.date).toBe(date);
    expect(out.blob).toBe(blob);
  });
});
