import { describe, it, expect } from 'vitest';
import {
  EXPORT_COLUMNS, MISC_PARAM_NAME_SEPARATOR, MISC_PARAM_ENTRY_SEPARATOR,
  formatCollectionDate, formatLatLon, formatMiscParam, fieldExport,
  derivePreparations, deriveDynamicProperties, LEGACY_PRESERVATION,
} from '../js/export-terms.js';

/**
 * Exports one value through the term map.
 *
 * @param {string} key - Field key.
 * @param {string} value - Stored value.
 * @param {string} [label] - Field label (used for misc_param names of unmapped keys).
 * @returns {import('../js/export-terms.js').ExportParts} Cells and misc_param entries.
 */
function exportValue(key, value, label = key) {
  return fieldExport({ key, label }, true).map(value);
}

describe('column catalog', () => {
  it('lists unique MIxS / Darwin Core names, misc_param and edit_log last', () => {
    const names = EXPORT_COLUMNS.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names.slice(0, 5)).toEqual(['samp_name', 'project_name', 'collection_date', 'lat_lon', 'geodeticDatum']);
    expect(names.slice(-2)).toEqual(['misc_param', 'edit_log']);
  });

  it('marks the columns every export has', () => {
    expect(EXPORT_COLUMNS.filter((c) => c.always).map((c) => c.name)).toEqual([
      'samp_name', 'project_name', 'collection_date', 'lat_lon', 'geodeticDatum',
      'preparations', 'dynamicProperties', 'misc_param', 'edit_log',
    ]);
  });
});

describe('formatCollectionDate', () => {
  it('adds seconds and the UTC offset to a stored local time', () => {
    expect(formatCollectionDate('2026-06-12T09:14')).toBe('2026-06-12T09:14:00-04:00');
    expect(formatCollectionDate('2026-01-15T09:30:00')).toBe('2026-01-15T09:30:00-05:00');
  });

  it('writes a stored UTC timestamp as local time with its offset', () => {
    expect(formatCollectionDate('2026-06-12T13:14:00.000Z')).toBe('2026-06-12T09:14:00-04:00');
  });

  it('uses the offset stored with the sample instead of the device zone', () => {
    expect(formatCollectionDate('2026-06-12T09:14', '+02:00')).toBe('2026-06-12T09:14:00+02:00');
    expect(formatCollectionDate('2026-01-15T09:30:00', '-08:00')).toBe('2026-01-15T09:30:00-08:00');
    expect(formatCollectionDate('2026-06-12T09:14', '+05:30')).toBe('2026-06-12T09:14:00+05:30');
  });

  it('falls back to the device zone when the stored offset is missing or damaged', () => {
    expect(formatCollectionDate('2026-06-12T09:14', null)).toBe('2026-06-12T09:14:00-04:00');
    expect(formatCollectionDate('2026-06-12T09:14', 'garbage')).toBe('2026-06-12T09:14:00-04:00');
  });

  it('keeps text it cannot read, and blank stays blank', () => {
    expect(formatCollectionDate('June 12')).toBe('June 12');
    expect(formatCollectionDate('')).toBe('');
    expect(formatCollectionDate(undefined)).toBe('');
  });
});

describe('formatLatLon', () => {
  it('writes latitude, a space, then longitude', () => {
    expect(formatLatLon(44.565312, -76.324701)).toBe('44.565312 -76.324701');
  });

  it('limits each number to 8 decimals', () => {
    expect(formatLatLon(44.1234567891, -76.0000000049)).toBe('44.12345679 -76');
  });

  it('is blank without a fix', () => {
    expect(formatLatLon(null, null)).toBe('');
    expect(formatLatLon(undefined, -76)).toBe('');
  });
});

describe('formatMiscParam', () => {
  it('joins "name;value" entries with " | " and skips blank values', () => {
    expect(MISC_PARAM_NAME_SEPARATOR).toBe(';');
    expect(MISC_PARAM_ENTRY_SEPARATOR).toBe(' | ');
    expect(formatMiscParam([['Secchi depth', '1.2 m'], ['Field notes', ''], ['Gloves', 'true']]))
      .toBe('Secchi depth;1.2 m | Gloves;true');
  });

  it('replaces separator characters inside names and values so entries still split', () => {
    expect(formatMiscParam([['a|b;c', 'loon; turtle | heron'], ['Line', 'one\ntwo']]))
      .toBe('a/b,c;loon; turtle / heron | Line;one two');
  });

  it('writes the full-width pipe "｜" as "/" in names and values', () => {
    expect(formatMiscParam([['a｜b', 'c｜d']])).toBe('a/b;c/d');
  });

  it('keeps ";" in a value: splitting on the first ";" still gives the name', () => {
    const [entry] = formatMiscParam([['Notes', 'a;b']]).split(MISC_PARAM_ENTRY_SEPARATOR);
    const at = entry.indexOf(MISC_PARAM_NAME_SEPARATOR);
    expect([entry.slice(0, at), entry.slice(at + 1)]).toEqual(['Notes', 'a;b']);
  });

  it('is blank when there are no entries', () => {
    expect(formatMiscParam([])).toBe('');
  });
});

describe('fieldExport', () => {
  it('writes samplers and collectors to recordedBy', () => {
    expect(exportValue('samplers', 'LS, AT').cells).toEqual({ recordedBy: 'LS, AT' });
    expect(exportValue('collectors', 'AT').cells).toEqual({ recordedBy: 'AT' });
  });

  it('writes measurements with their MIxS unit, and odd text as typed', () => {
    expect(exportValue('volume_filtered_ml', '1000').cells).toEqual({ samp_vol_we_dna_ext: '1000 milliliter' });
    expect(exportValue('water_temp_c', '18.4').cells).toEqual({ temp: '18.4 degree Celsius' });
    expect(exportValue('conductivity_us_cm', '182').cells).toEqual({ conduc: '182 microSiemens per centimeter' });
    expect(exportValue('turbidity_ntu', '2.1').cells).toEqual({ turbidity: '2.1 nephelometric turbidity units' });
    expect(exportValue('depth_m', '-0.5').cells).toEqual({ depth: '-0.5 meter' });
    expect(exportValue('depth_m', 'about 1').cells).toEqual({ depth: 'about 1' });
    expect(exportValue('ph', '7.9').cells).toEqual({ ph: '7.9' });
  });

  it('writes the ENVO term for an Environmental Medium choice', () => {
    expect(exportValue('env_medium', 'Marine water').cells).toEqual({ env_medium: 'ocean water [ENVO:00002149]' });
    expect(exportValue('env_medium', 'Peat').cells).toEqual({ env_medium: 'Peat' });
  });

  it('writes ENVO scale choices unchanged', () => {
    expect(exportValue('env_broad_scale', 'freshwater lake biome [ENVO:01000252]').cells)
      .toEqual({ env_broad_scale: 'freshwater lake biome [ENVO:01000252]' });
    expect(exportValue('env_local_scale', 'lake [ENVO:00000020]').cells)
      .toEqual({ env_local_scale: 'lake [ENVO:00000020]' });
  });

  it('splits a filter choice into size_frac and a filter material entry', () => {
    expect(exportValue('filter', '0.22 µm Sterivex (PES)')).toEqual({
      cells: { size_frac: '0.22 micrometer' }, misc: [['Filter material', 'Sterivex (PES)']],
    });
    expect(exportValue('filter', 'Other')).toEqual({ cells: {}, misc: [['Filter material', 'Other']] });
  });

  it('writes the three storage fields to their MIxS columns', () => {
    expect(exportValue('samp_store_sol', '95% Ethanol').cells).toEqual({ samp_store_sol: '95% Ethanol' });
    expect(exportValue('samp_store_sol', 'None').cells).toEqual({ samp_store_sol: 'none' });
    expect(exportValue('samp_store_temp', '-20 °C (freezer)').cells).toEqual({ samp_store_temp: '-20 degree Celsius' });
    expect(exportValue('samp_store_temp', 'Room temp (no cooling)').cells).toEqual({ samp_store_temp: 'ambient temperature' });
    expect(exportValue('samp_stor_device', 'Cryovial / tube').cells).toEqual({ samp_stor_device: 'Cryovial / tube' });
  });

  it('splits an old single Preservation value into the three storage columns', () => {
    expect(exportValue('preservation', 'Frozen (-20°C)').cells).toEqual({ samp_store_temp: '-20 degree Celsius' });
    expect(exportValue('preservation', '95% Ethanol (Cryovial)').cells)
      .toEqual({ samp_store_sol: '95% Ethanol', samp_stor_device: 'Cryovial / tube' });
    expect(exportValue('preservation', 'Dry ice').misc).toEqual([['Preservation', 'Dry ice']]);
    expect(fieldExport({ key: 'preservation', label: 'Preservation' }, true).fallback).toBe(true);
  });

  it('covers every old Preservation choice of both presets', () => {
    expect(Object.keys(LEGACY_PRESERVATION).sort()).toEqual([
      "Longmire's buffer", '95% Ethanol', '95% Ethanol (Cryovial)', 'ATL buffer', 'Cold chain / Ice (4°C)',
      'FTA Card', 'Frozen (-20°C)', 'Liquid N2 / Flash frozen', 'Pressed voucher', 'RNAlater (Cryovial)',
      'Silica desiccant', 'Silica desiccant (Zip-lock/Envelope)',
    ].sort());
  });

  it('writes organismal fields to host terms', () => {
    expect(exportValue('taxon_id', 'Chrysemys picta').cells).toEqual({ specific_host: 'Chrysemys picta' });
    expect(exportValue('host_tag_id', 'PT-1').cells).toEqual({ host_subject_id: 'PT-1' });
    expect(exportValue('tissue', 'Blood').cells).toEqual({ env_medium: 'Blood' });
    expect(exportValue('life_stage', 'Adult').cells).toEqual({ host_life_stage: 'Adult' });
    expect(exportValue('health', 'Parasitized').cells).toEqual({ host_disease_stat: 'Parasitized' });
    expect(exportValue('voucher_id', 'QUBS-1').cells).toEqual({ source_mat_id: 'QUBS-1' });
    expect(exportValue('sample_size', '4 punches').cells).toEqual({ samp_size: '4 punches' });
  });

  it('writes animal sexes to host_sex and plant sex types to plant_sex', () => {
    expect(exportValue('sex', 'Female').cells).toEqual({ host_sex: 'female' });
    expect(exportValue('sex', 'Indeterminate / N/A').cells).toEqual({ host_sex: 'undeclared' });
    expect(exportValue('sex', 'Dioecious').cells).toEqual({ plant_sex: 'Dioecious' });
  });

  it('puts fields with no MIxS term into misc_param, with the unit where known', () => {
    expect(exportValue('secchi_depth_m', '1.2').misc).toEqual([['Secchi depth', '1.2 m']]);
    expect(exportValue('species_observed', 'Common loon').misc).toEqual([['Visual species observed', 'Common loon']]);
    expect(exportValue('field_notes', 'Windy').misc).toEqual([['Field notes', 'Windy']]);
    expect(exportValue('organism_group', 'Fungi/Lichen').misc).toEqual([['Organism group', 'Fungi/Lichen']]);
    expect(exportValue('biometric', 'DBH 38 cm').misc).toEqual([['Biometric measurement', 'DBH 38 cm']]);
    expect(exportValue('microhabitat', 'Log').misc).toEqual([['Microhabitat', 'Log']]);
  });

  it('puts custom fields, QA/QC boxes, and the old combined turbidity field into misc_param under their label', () => {
    expect(exportValue('custom_1a2b', '2.5 m', 'Depth to ice').misc).toEqual([['Depth to ice', '2.5 m']]);
    expect(exportValue('qaqc_gloves_used', 'true', 'QA/QC: Sterile Gloves Worn?').misc)
      .toEqual([['QA/QC: Sterile Gloves Worn?', 'true']]);
    expect(exportValue('turbidity', '2.1', 'Turbidity (NTU) / Secchi (m)').misc)
      .toEqual([['Turbidity (NTU) / Secchi (m)', '2.1']]);
  });

  it('writes text typed after Other in the column the listed choices use', () => {
    expect(exportValue('filter', 'Nylon mesh 20 µm')).toEqual({ cells: {}, misc: [['Filter material', 'Nylon mesh 20 µm']] });
    expect(exportValue('sex', 'Gynodioecious')).toEqual({ cells: { host_sex: 'Gynodioecious' }, misc: [] });
    expect(exportValue('samp_store_temp', '-30 °C (chest freezer)').cells).toEqual({ samp_store_temp: '-30 °C (chest freezer)' });
    expect(exportValue('samp_store_sol', 'DESS').cells).toEqual({ samp_store_sol: 'DESS' });
    expect(exportValue('env_medium', 'Snowpack').cells).toEqual({ env_medium: 'Snowpack' });
    expect(exportValue('sample_type', 'Trip blank')).toEqual({ cells: {}, misc: [] });
    expect(exportValue('organism_group', 'Protista').misc).toEqual([['Organism group', 'Protista']]);
  });

  it('uses only misc_param when the term map is off (v1 projects)', () => {
    expect(fieldExport({ key: 'ph', label: 'ph' }, false).map('7')).toEqual({ cells: {}, misc: [['ph', '7']] });
  });

  it('ignores names inherited from Object.prototype', () => {
    expect(exportValue('constructor', 'x').misc).toEqual([['constructor', 'x']]);
  });

  it('lists the columns each mapped field can fill', () => {
    expect(fieldExport({ key: 'preservation', label: 'P' }, true).columns)
      .toEqual(['samp_store_sol', 'samp_store_temp', 'samp_stor_device']);
    expect(fieldExport({ key: 'sex', label: 'Sex' }, true).columns).toEqual(['host_sex', 'plant_sex']);
    expect(fieldExport({ key: 'custom_1', label: 'X' }, true).columns).toEqual([]);
  });
});

describe('derivePreparations', () => {
  it.each([
    ['Freshwater', 'aquatic_eDNA'], ['Marine water', 'aquatic_eDNA'], ['Estuarine', 'aquatic_eDNA'],
    ['Sediment', 'sed_eDNA'], ['Soil', 'other_eDNA'], ['Biofilm', 'other_eDNA'],
  ])('maps Environmental Medium %s to %s', (medium, preparation) => {
    expect(derivePreparations('aquatic', { env_medium: medium })).toBe(preparation);
  });

  it('is other_eDNA for an Environmental Medium typed after Other', () => {
    expect(derivePreparations('aquatic', { env_medium: 'Snowpack' })).toBe('other_eDNA');
    expect(derivePreparations('aquatic', { env_medium: '   ' })).toBe('');
  });

  it('is tissue for every organismal sample', () => {
    expect(derivePreparations('organismal', {})).toBe('tissue');
  });

  it('is blank when it cannot be known', () => {
    expect(derivePreparations('aquatic', {})).toBe('');
    expect(derivePreparations('custom', { env_medium: 'Freshwater' })).toBe('aquatic_eDNA');
    expect(derivePreparations(null, { env_medium: 'Freshwater' })).toBe('');
  });
});

describe('deriveDynamicProperties', () => {
  it.each([
    ['Field Sample', 'sample'],
    ['Field Negative Control (Blank)', 'field negative control'],
    ['Equipment (Filter) Blank', 'filter negative control'],
    ['Equipment Blank', 'filter negative control'],
  ])('maps Sample Type %s to %s', (type, value) => {
    expect(deriveDynamicProperties('aquatic', { sample_type: type })).toBe(`{"sample_type": "${value}"}`);
  });

  it('marks every organismal sample as a sample', () => {
    expect(deriveDynamicProperties('organismal', {})).toBe('{"sample_type": "sample"}');
  });

  it('keeps an unknown sample type as valid JSON, and blank when there is none', () => {
    expect(JSON.parse(deriveDynamicProperties('aquatic', { sample_type: 'Trip "B" blank' })))
      .toEqual({ sample_type: 'Trip "B" blank' });
    expect(deriveDynamicProperties('aquatic', {})).toBe('');
    expect(deriveDynamicProperties(null, { sample_type: 'Field Sample' })).toBe('');
  });
});
