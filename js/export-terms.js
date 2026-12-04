// Export terms: which MIxS v7.0.1 / Darwin Core column each stored value goes
// to, how values are written there, and the misc_param catch-all column.
// docs/data-dictionary.md describes every column for people reading an export.
import { resolveChoiceAlias } from './field-model.js';
import { ENV_MEDIUM_TERMS, STORAGE_TEMPERATURES } from './vocabularies.js';
import { parseLocalTime, formatUtcOffset, pad2, UTC_OFFSET } from './util.js';
import { sanitizePipes } from './reserved-pipe.js';

/**
 * One column of an export.
 *
 * @typedef {Object} ExportColumn
 * @property {string} name - Column name (CSV header and SQLite column): a MIxS
 *   v7.0.1 slot name, a Darwin Core term name, or edit_log.
 * @property {boolean} always - True when every export has the column; otherwise
 *   it appears only when a project field fills it.
 */

/**
 * What one stored value adds to an export row.
 *
 * @typedef {Object} ExportParts
 * @property {Record<string, string>} cells - Column name -> cell text.
 * @property {Array<[string, string]>} misc - misc_param entries as [name, value].
 */

/**
 * How one field is exported.
 *
 * @typedef {Object} FieldExport
 * @property {string[]} columns - Columns the field can fill (empty for misc_param only).
 * @property {(value: string) => ExportParts} map - Converts a non-blank stored value.
 * @property {boolean} [fallback] - True when the field fills only cells that
 *   newer fields of the same sample left blank.
 */

/** Separates a misc_param name from its value (MIxS: "{text};{float} {unit}"). */
export const MISC_PARAM_NAME_SEPARATOR = ';';

/**
 * Separates misc_param entries within the one misc_param cell. These are the
 * only "|" characters in any export (js/reserved-pipe.js).
 */
export const MISC_PARAM_ENTRY_SEPARATOR = ' | ';

/** Joins two values that fill the same column (for example Sampler(s) and Collector(s)). */
export const SHARED_COLUMN_SEPARATOR = '; ';

/**
 * Every column an export can have, in export order.
 *
 * @type {ReadonlyArray<ExportColumn>}
 */
export const EXPORT_COLUMNS = Object.freeze([
  { name: 'samp_name', always: true },
  { name: 'project_name', always: true },
  { name: 'collection_date', always: true },
  { name: 'lat_lon', always: true },
  { name: 'geodeticDatum', always: true },
  { name: 'recordedBy', always: false },
  { name: 'geo_loc_name', always: false },
  { name: 'env_broad_scale', always: false },
  { name: 'env_local_scale', always: false },
  { name: 'env_medium', always: false },
  { name: 'preparations', always: true },
  { name: 'dynamicProperties', always: true },
  { name: 'samp_collect_device', always: false },
  { name: 'samp_vol_we_dna_ext', always: false },
  { name: 'size_frac', always: false },
  { name: 'samp_store_sol', always: false },
  { name: 'samp_store_temp', always: false },
  { name: 'samp_stor_device', always: false },
  { name: 'temp', always: false },
  { name: 'ph', always: false },
  { name: 'conduc', always: false },
  { name: 'turbidity', always: false },
  { name: 'depth', always: false },
  { name: 'specific_host', always: false },
  { name: 'host_subject_id', always: false },
  { name: 'samp_size', always: false },
  { name: 'host_life_stage', always: false },
  { name: 'host_sex', always: false },
  { name: 'plant_sex', always: false },
  { name: 'host_disease_stat', always: false },
  { name: 'source_mat_id', always: false },
  { name: 'misc_param', always: true },
  { name: 'edit_log', always: true },
]);

/** A plain number as typed: optional minus, digits, optional decimals. */
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;

/**
 * Appends a unit to a plain number.
 *
 * @param {string} value - Stored value.
 * @param {string} [unit] - Unit to append, e.g. 'meter'.
 * @returns {string} "value unit" when the value is a plain number and a unit
 *   is given; otherwise the trimmed value as typed.
 */
function withUnit(value, unit) {
  const text = value.trim();
  return unit && PLAIN_NUMBER.test(text) ? `${text} ${unit}` : text;
}

/**
 * Looks a value up in a table.
 *
 * @param {Readonly<Record<string, string>>} table - Stored value -> export value.
 * @returns {(value: string) => string} Returns the table value, or the value
 *   unchanged when the table has no own entry for it.
 */
function lookup(table) {
  return (value) => (Object.prototype.hasOwnProperty.call(table, value) ? table[value] : value);
}

/**
 * Builds the export of a field that fills one column.
 *
 * @param {string} name - Column name.
 * @param {(value: string) => string} [format] - Converts the stored value.
 * @returns {FieldExport} The field export.
 */
function column(name, format = (value) => value) {
  return { columns: [name], map: (value) => ({ cells: { [name]: format(value) }, misc: [] }) };
}

/**
 * Builds the export of a measurement column: the value plus its MIxS unit.
 *
 * @param {string} name - Column name.
 * @param {string} unit - Unit written after a plain number, e.g. 'meter'.
 * @returns {FieldExport} The field export.
 */
function measured(name, unit) {
  return column(name, (value) => withUnit(value, unit));
}

/**
 * Builds the export of a field that has no MIxS term: one misc_param entry.
 *
 * @param {string} name - Parameter name written before the separator.
 * @param {string} [unit] - Unit written after a plain number.
 * @returns {FieldExport} The field export.
 */
function misc(name, unit) {
  return { columns: [], map: (value) => ({ cells: {}, misc: [[name, withUnit(value, unit)]] }) };
}

/**
 * Where the Sampler(s) and Collector(s) values go. Darwin Core recordedBy
 * today; to move them to misc_param, change this one line to
 * `misc('Recorded by')`.
 *
 * @type {FieldExport}
 */
const PEOPLE_EXPORT = column('recordedBy');

/**
 * size_frac value and filter material for each Filter choice.
 *
 * @type {Readonly<Record<string, [string, string]>>}
 * @remarks size_frac is the pore size only: MIxS describes the slot as
 * "filtering pore size", and eDNA is kept on the filter, not in the filtrate.
 */
const FILTERS = Object.freeze({
  '0.22 µm Sterivex (PES)': ['0.22 micrometer', 'Sterivex (PES)'],
  '0.45 µm Cellulose Nitrate': ['0.45 micrometer', 'Cellulose Nitrate'],
  '0.8 µm MCE': ['0.8 micrometer', 'MCE'],
  '1.2 µm Glass Fiber': ['1.2 micrometer', 'Glass Fiber'],
});

/**
 * Storage columns for each choice of the single Preservation field that
 * projects created before the split still have.
 *
 * @type {Readonly<Record<string, Readonly<Record<string, string>>>>}
 */
export const LEGACY_PRESERVATION = Object.freeze({
  'Cold chain / Ice (4°C)': { samp_store_temp: '4 degree Celsius' },
  'Frozen (-20°C)': { samp_store_temp: '-20 degree Celsius' },
  '95% Ethanol': { samp_store_sol: '95% Ethanol' },
  "Longmire's buffer": { samp_store_sol: "Longmire's buffer" },
  'ATL buffer': { samp_store_sol: 'ATL buffer' },
  'Silica desiccant': { samp_store_sol: 'Silica desiccant (dry)' },
  '95% Ethanol (Cryovial)': { samp_store_sol: '95% Ethanol', samp_stor_device: 'Cryovial / tube' },
  'RNAlater (Cryovial)': { samp_store_sol: 'RNAlater', samp_stor_device: 'Cryovial / tube' },
  'Silica desiccant (Zip-lock/Envelope)': { samp_store_sol: 'Silica desiccant (dry)', samp_stor_device: 'Zip-lock bag or envelope' },
  'Liquid N2 / Flash frozen': { samp_store_temp: '-196 degree Celsius' },
  'FTA Card': { samp_stor_device: 'FTA card' },
  'Pressed voucher': { samp_stor_device: 'Herbarium sheet (pressed)' },
});

/** host_sex enum value (MIxS v7.0.1) for each animal Sex choice. */
const HOST_SEX = Object.freeze({
  Female: 'female',
  Male: 'male',
  Hermaphrodite: 'hermaphrodite',
  'Indeterminate / N/A': 'undeclared',
});

/** Sex choices that are plant sex types (MIxS PlantSexEnum values). */
const PLANT_SEX = new Set(['Monoecious', 'Dioecious']);

/**
 * Export of each preset field, by field key. Keys not listed here (custom
 * fields, QA/QC boxes, v1 fields, removed fields) go to misc_param under
 * their label.
 *
 * @type {Readonly<Record<string, FieldExport>>}
 */
const FIELD_EXPORTS = Object.freeze({
  samplers: PEOPLE_EXPORT,
  collectors: PEOPLE_EXPORT,
  site_name: column('geo_loc_name'),
  sample_type: { columns: [], map: () => ({ cells: {}, misc: [] }) },
  env_broad_scale: column('env_broad_scale'),
  env_local_scale: column('env_local_scale'),
  env_medium: column('env_medium', lookup(ENV_MEDIUM_TERMS)),
  collection_method: column('samp_collect_device'),
  volume_filtered_ml: measured('samp_vol_we_dna_ext', 'milliliter'),
  filter: {
    columns: ['size_frac'],
    map: (value) => (Object.prototype.hasOwnProperty.call(FILTERS, value)
      ? { cells: { size_frac: FILTERS[value][0] }, misc: [['Filter material', FILTERS[value][1]]] }
      : { cells: {}, misc: [['Filter material', value]] }),
  },
  samp_store_sol: column('samp_store_sol', (value) => (value === 'None' ? 'none' : value)),
  samp_store_temp: column('samp_store_temp', lookup(STORAGE_TEMPERATURES)),
  samp_stor_device: column('samp_stor_device'),
  preservation: {
    columns: ['samp_store_sol', 'samp_store_temp', 'samp_stor_device'],
    fallback: true,
    map: (value) => (Object.prototype.hasOwnProperty.call(LEGACY_PRESERVATION, value)
      ? { cells: { ...LEGACY_PRESERVATION[value] }, misc: [] }
      : { cells: {}, misc: [['Preservation', value]] }),
  },
  water_temp_c: measured('temp', 'degree Celsius'),
  ph: column('ph'),
  conductivity_us_cm: measured('conduc', 'microSiemens per centimeter'),
  turbidity_ntu: measured('turbidity', 'nephelometric turbidity units'),
  secchi_depth_m: misc('Secchi depth', 'm'),
  depth_m: measured('depth', 'meter'),
  species_observed: misc('Visual species observed'),
  field_notes: misc('Field notes'),
  organism_group: misc('Organism group'),
  taxon_id: column('specific_host'),
  host_tag_id: column('host_subject_id'),
  tissue: column('env_medium'),
  sample_size: column('samp_size'),
  life_stage: column('host_life_stage'),
  sex: {
    columns: ['host_sex', 'plant_sex'],
    map: (value) => (PLANT_SEX.has(value)
      ? { cells: { plant_sex: value }, misc: [] }
      : { cells: { host_sex: lookup(HOST_SEX)(value) }, misc: [] }),
  },
  biometric: misc('Biometric measurement'),
  health: column('host_disease_stat'),
  voucher_id: column('source_mat_id'),
  microhabitat: misc('Microhabitat'),
});

/**
 * Returns how a field is exported.
 *
 * @param {{ key: string, label: string }} field - Field key and label.
 * @param {boolean} useTerms - False for v1 projects: their keys are typed
 *   names, so every field goes to misc_param.
 * @returns {FieldExport} The field's export; misc_param under the field label
 *   when the key has no mapped term.
 * @example
 * fieldExport({ key: 'depth_m', label: 'Sampling Depth (m)' }, true).map('2.5');
 * // { cells: { depth: '2.5 meter' }, misc: [] }
 */
export function fieldExport(field, useTerms) {
  if (useTerms && Object.prototype.hasOwnProperty.call(FIELD_EXPORTS, field.key)) return FIELD_EXPORTS[field.key];
  return misc(field.label);
}

/**
 * preparations value for each Environmental Medium choice (Allen, 2026-12-02).
 *
 * @type {Readonly<Record<string, string>>}
 */
const PREPARATIONS = Object.freeze({
  Freshwater: 'aquatic_eDNA',
  'Marine water': 'aquatic_eDNA',
  Estuarine: 'aquatic_eDNA',
  Sediment: 'sed_eDNA',
  Soil: 'other_eDNA',
  Biofilm: 'other_eDNA',
});

/**
 * preparations value for an Environmental Medium typed after Other: the
 * catch-all Allen uses for media that are neither water nor sediment.
 */
const TYPED_MEDIUM_PREPARATION = 'other_eDNA';

/**
 * Derives the Darwin Core preparations value of a sample.
 *
 * @param {string|null} templateId - Project preset ('aquatic', 'organismal',
 *   'custom') or null for v1 projects.
 * @param {Record<string, string>} metadata - Stored values by field key.
 * @returns {string} 'tissue' for organismal projects; otherwise the value for
 *   the stored Environmental Medium choice, 'other_eDNA' for a medium typed
 *   after Other; '' when there is no medium or the project is v1.
 * @example
 * derivePreparations('aquatic', { env_medium: 'Sediment' }); // 'sed_eDNA'
 * derivePreparations('aquatic', { env_medium: 'Snowpack' }); // 'other_eDNA'
 */
export function derivePreparations(templateId, metadata) {
  if (templateId === null) return '';
  if (templateId === 'organismal') return 'tissue';
  const medium = String(metadata.env_medium ?? '');
  if (Object.prototype.hasOwnProperty.call(PREPARATIONS, medium)) return PREPARATIONS[medium];
  return medium.trim() === '' ? '' : TYPED_MEDIUM_PREPARATION;
}

/**
 * dynamicProperties sample_type value for each Sample Type choice (Allen, 2026-12-02).
 *
 * @type {Readonly<Record<string, string>>}
 */
const SAMPLE_TYPES = Object.freeze({
  'Field Sample': 'sample',
  'Field Negative Control (Blank)': 'field negative control',
  'Equipment (Filter) Blank': 'filter negative control',
});

/**
 * Derives the Darwin Core dynamicProperties value of a sample.
 *
 * @param {string|null} templateId - Project preset, or null for v1 projects.
 * @param {Record<string, string>} metadata - Stored values by field key.
 * @returns {string} JSON text such as {"sample_type": "sample"}; '' when the
 *   project has no sample type.
 * @remarks Organismal samples are always "sample". A Sample Type choice that
 * is not in the table is written as typed, so no value is lost.
 * @example
 * deriveDynamicProperties('aquatic', { sample_type: 'Equipment (Filter) Blank' });
 * // '{"sample_type": "filter negative control"}'
 */
export function deriveDynamicProperties(templateId, metadata) {
  if (templateId === null) return '';
  let type = '';
  if (templateId === 'organismal') {
    type = 'sample';
  } else {
    const stored = String(metadata.sample_type ?? '').trim();
    if (stored !== '') type = lookup(SAMPLE_TYPES)(resolveChoiceAlias(stored));
  }
  return type === '' ? '' : `{"sample_type": ${JSON.stringify(type)}}`;
}

/** A full ISO 8601 timestamp with a Z or a numeric UTC offset. */
const ZONED_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * Writes a sample's time as ISO 8601 local time with its UTC offset.
 *
 * @param {string|undefined} scannedAt - Stored time: local "YYYY-MM-DDTHH:MM"
 *   (current form) or a full ISO timestamp (older records).
 * @param {string|null} [storedOffset] - The sample's scannedAtOffset ("+HH:MM"),
 *   stored when it was saved. Missing on samples saved by older versions.
 * @returns {string} For example "2026-06-12T09:14:00-04:00"; text that is not a
 *   time is returned unchanged; '' when blank.
 * @remarks A local time with a valid stored offset is written with that
 * offset, so an export made in another time zone stays right. Without one, the
 * offset is the one this device's time zone has on that date, which is right
 * when the export is made in the zone where the samples were taken.
 * @example
 * formatCollectionDate('2026-06-12T09:14', '+02:00'); // '2026-06-12T09:14:00+02:00'
 * formatCollectionDate('2026-06-12T09:14'); // '2026-06-12T09:14:00-04:00' (in Toronto)
 */
export function formatCollectionDate(scannedAt, storedOffset) {
  if (!scannedAt) return '';
  const local = parseLocalTime(scannedAt);
  if (!local && !ZONED_TIME.test(scannedAt)) return scannedAt;
  const date = local ?? new Date(scannedAt);
  if (Number.isNaN(date.getTime())) return scannedAt;
  const offset = local && typeof storedOffset === 'string' && UTC_OFFSET.test(storedOffset)
    ? storedOffset
    : formatUtcOffset(date);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
    + `T${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}${offset}`;
}

/**
 * Writes a GPS fix as MIxS lat_lon.
 *
 * @param {number|null|undefined} latitude - Decimal degrees.
 * @param {number|null|undefined} longitude - Decimal degrees.
 * @returns {string} "lat lon" with at most 8 decimals each; '' without a fix.
 * @example
 * formatLatLon(44.565312, -76.324701); // '44.565312 -76.324701'
 */
export function formatLatLon(latitude, longitude) {
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return '';
  return `${Number(latitude.toFixed(8))} ${Number(longitude.toFixed(8))}`;
}

/**
 * Makes a misc_param value safe inside its entry.
 *
 * @param {string} text - The value.
 * @returns {string} The text with the reserved pipes "|" and "｜" as "/" and
 *   line breaks as spaces, trimmed. ";" is kept: a reader splits each entry on
 *   its first ";", and names never hold one (see miscName).
 */
function miscValue(text) {
  return sanitizePipes(text).replace(/\s*[\r\n]+\s*/g, ' ').trim();
}

/**
 * Makes a misc_param name safe inside its entry.
 *
 * @param {string} text - The name, for example a custom field label.
 * @returns {string} The text as miscValue() writes it, with ";" also written as ",".
 */
function miscName(text) {
  return miscValue(text).replace(/;/g, ',');
}

/**
 * Writes misc_param entries as one cell.
 *
 * @param {Array<[string, string]>} entries - [name, value] pairs in order.
 * @returns {string} "name;value | name;value"; entries with a blank value are left out.
 * @remarks The " | " separators are the only "|" characters an export holds:
 * "|" and "｜" inside a name or value are written as "/", and ";" inside a name
 * as ",". Splitting on " | " and then on the first ";" always gives back each
 * name and value.
 * @example
 * formatMiscParam([['Secchi depth', '1.2 m'], ['Field notes', 'windy']]); // 'Secchi depth;1.2 m | Field notes;windy'
 */
export function formatMiscParam(entries) {
  return entries
    .filter(([, value]) => String(value ?? '').trim() !== '')
    .map(([name, value]) => `${miscName(name)}${MISC_PARAM_NAME_SEPARATOR}${miscValue(String(value))}`)
    .join(MISC_PARAM_ENTRY_SEPARATOR);
}
