import { describe, it, expect } from 'vitest';
import {
  ENV_BROAD_SCALE_OPTIONS, ENV_LOCAL_SCALE_OPTIONS, ENV_MEDIUM_TERMS, optionText,
  STORAGE_TEMPERATURES, STORAGE_SOLUTIONS, STORAGE_DEVICES,
} from '../js/vocabularies.js';

/** MIxS value format for ontology terms: "term label [ENVO:00000000]". */
const ENVO_TERM = /^[a-z][a-z ]*[a-z] \[ENVO:\d{8}\]$/;

describe('ENVO pick lists', () => {
  it.each([
    ['env_broad_scale', ENV_BROAD_SCALE_OPTIONS],
    ['env_local_scale', ENV_LOCAL_SCALE_OPTIONS],
    ['env_medium', Object.values(ENV_MEDIUM_TERMS)],
  ])('%s values use the MIxS "label [ENVO:id]" form, with no repeats', (_name, values) => {
    expect(values.length).toBeGreaterThan(1);
    values.forEach((v) => expect(v).toMatch(ENVO_TERM));
    expect(new Set(values).size).toBe(values.length);
  });

  it('offers only biomes as broad-scale choices', () => {
    ENV_BROAD_SCALE_OPTIONS.forEach((v) => expect(v).toMatch(/ biome \[/));
  });

  it('includes the common freshwater, marine, estuarine, and land contexts', () => {
    expect(ENV_BROAD_SCALE_OPTIONS).toEqual(expect.arrayContaining([
      'freshwater lake biome [ENVO:01000252]',
      'freshwater river biome [ENVO:01000253]',
      'marine biome [ENVO:00000447]',
      'estuarine biome [ENVO:01000020]',
      'terrestrial biome [ENVO:00000446]',
    ]));
    expect(ENV_LOCAL_SCALE_OPTIONS).toEqual(expect.arrayContaining([
      'lake [ENVO:00000020]', 'river [ENVO:00000022]', 'stream [ENVO:00000023]',
      'estuary [ENVO:00000045]', 'sea coast [ENVO:00000303]',
    ]));
  });

  it('maps every Environmental Medium choice to its ENVO material', () => {
    expect(ENV_MEDIUM_TERMS).toEqual({
      Freshwater: 'fresh water [ENVO:00002011]',
      'Marine water': 'ocean water [ENVO:00002149]',
      Estuarine: 'estuarine water [ENVO:01000301]',
      Sediment: 'sediment [ENVO:00002007]',
      Soil: 'soil [ENVO:00001998]',
      Biofilm: 'biofilm [ENVO:00002034]',
    });
  });
});

describe('storage pick lists', () => {
  it('maps every Storage Temperature choice to a MIxS samp_store_temp value', () => {
    expect(Object.values(STORAGE_TEMPERATURES)).toEqual([
      'ambient temperature', '4 degree Celsius', '-20 degree Celsius', '-80 degree Celsius', '-196 degree Celsius',
    ]);
  });

  it('offers short solution and container lists with a "None" solution', () => {
    expect(STORAGE_SOLUTIONS).toEqual(['None', '95% Ethanol', "Longmire's buffer", 'ATL buffer', 'RNAlater', 'Silica desiccant (dry)']);
    expect(STORAGE_DEVICES).toEqual(['Cryovial / tube', 'Sterivex housing', 'Zip-lock bag', 'Envelope', 'FTA card', 'Herbarium sheet (pressed)']);
  });
});

describe('optionText', () => {
  it('shows an ontology choice without its id', () => {
    expect(optionText('freshwater lake biome [ENVO:01000252]')).toBe('freshwater lake biome');
  });

  it('shows any other choice unchanged', () => {
    expect(optionText('Field Sample')).toBe('Field Sample');
    expect(optionText('Fin [clip]')).toBe('Fin [clip]');
  });
});
