import { describe, it, expect } from 'vitest';
import { sanitizeFilename, replaceUnsafeFilenameChars, formatCoordinates, utcOffsetAt } from '../js/util.js';

describe('utcOffsetAt', () => {
  // vitest runs with TZ=America/Toronto.
  it('gives the device zone offset on the date of a local time', () => {
    expect(utcOffsetAt('2026-06-12T09:14')).toBe('-04:00');
    expect(utcOffsetAt('2026-01-15T09:30:00')).toBe('-05:00');
  });

  it('gives null for text that is not a local time', () => {
    expect(utcOffsetAt('')).toBeNull();
    expect(utcOffsetAt('June 12')).toBeNull();
    expect(utcOffsetAt(undefined)).toBeNull();
  });
});

describe('sanitizeFilename', () => {
  it.each([
    ['River Study', 'River_Study'],
    ['Study #1 (2026)', 'Study_1_2026'],
    ['a---b   c', 'a_b_c'],
    ['  hello!  ', 'hello'],
    ['River ABC', 'River_ABC'],
    ['../../etc/passwd', 'etc_passwd'],
    ['', ''],
    ['!!!', ''],
  ])('turns "%s" into "%s"', (input, expected) => {
    expect(sanitizeFilename(input)).toBe(expected);
  });

  it.each([
    ['Rivière Étude', 'Rivière_Étude'],
    ['河川調査 2026', '河川調査_2026'],
    ['Søndre Strømfjord', 'Søndre_Strømfjord'],
    ['Café pond', 'Café_pond'],
  ])('keeps the letters of "%s"', (input, expected) => {
    expect(sanitizeFilename(input)).toBe(expected);
  });

  it('drops symbols and emoji', () => {
    expect(sanitizeFilename('Lake \u{1F41F} survey ± 5')).toBe('Lake_survey_5');
  });
});

describe('replaceUnsafeFilenameChars', () => {
  it('keeps hyphens, dots, spaces, and non-ASCII letters', () => {
    expect(replaceUnsafeFilenameChars('S-001.A Étang')).toBe('S-001.A Étang');
  });

  it('replaces path separators, reserved characters, and control characters', () => {
    expect(replaceUnsafeFilenameChars('a/b\\c:d*e?f"g<h>i|j\u0000k\nl')).toBe('a_b_c_d_e_f_g_h_i_j_k_l');
  });

  it('replaces a run of unsafe characters with a single underscore', () => {
    expect(replaceUnsafeFilenameChars('https://x')).toBe('https_x');
  });

  it('replaces the full-width pipe "｜" (reserved by the app) too', () => {
    expect(replaceUnsafeFilenameChars('S｜001')).toBe('S_001');
  });
});

describe('file names never hold a reserved pipe', () => {
  it('sanitizeFilename drops "|" and "｜"', () => {
    expect(sanitizeFilename('Lake|North｜2026')).toBe('Lake_North_2026');
  });
});

describe('formatCoordinates', () => {
  it('shows 6 decimal places and the accuracy as a whole number of meters', () => {
    expect(formatCoordinates(44.5653, -76.3247, 5.6)).toBe('Lat: 44.565300, Lon: -76.324700 (±6m)');
  });

  it('formats the equator, the antimeridian, and sub-meter accuracy', () => {
    expect(formatCoordinates(0, -180, 0.4)).toBe('Lat: 0.000000, Lon: -180.000000 (±0m)');
  });
});
