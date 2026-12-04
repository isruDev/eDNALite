// Metadata field definitions: the v2 project schema and v1 compatibility.
import { parseProject } from './db.js';

/**
 * @typedef {'text'|'number'|'choice'|'checkbox'} FieldType
 * @typedef {'required'|'qaqc'|'optional'} FieldStatus
 */

/**
 * A project metadata field. `key` is the stable storage key used in
 * sample.metadata; `label` is what the user sees and may be renamed freely.
 *
 * @typedef {Object} FieldDef
 * @property {string} key - Stable key into sample.metadata. Never changes after creation.
 * @property {string} label - Display label (UI text).
 * @property {FieldType} type - Input type.
 * @property {FieldStatus} status - 'required' must be non-blank, 'qaqc' must be checked.
 * @property {string[]} [options] - Allowed values for 'choice' fields.
 * @property {string} [unit] - Unit shown next to the input (e.g. 'mL').
 * @property {string} [dwc] - Darwin Core term this field maps to.
 * @property {string} [mixs] - MIxS v7.0.1 term this field maps to ('misc_param' when MIxS has none).
 * @property {string} [description] - Help text from the template document.
 * @property {FieldFormat} [format] - Format the value must have (checked before a save).
 */

/**
 * @typedef {'geo_loc_name'} FieldFormat
 */

/**
 * A field whose value does not have the field's format.
 *
 * @typedef {Object} FormatProblem
 * @property {string} key - Field key.
 * @property {string} label - Field label.
 * @property {string} message - What to type instead.
 */

/**
 * @typedef {Object} ProjectSchema
 * @property {string} title - Project title.
 * @property {string|null} templateId - Preset the project started from ('aquatic',
 *   'organismal', 'custom'), or null for v1 projects.
 * @property {FieldDef[]} fields - Metadata fields in display order.
 */

/**
 * Fields every sample records automatically. They live on the sample record
 * itself (not in sample.metadata) and cannot be removed from a project.
 *
 * @type {ReadonlyArray<{ label: string, sampleProp: string, dwc: string, mixs: string }>}
 */
export const BUILTIN_FIELDS = Object.freeze([
  { label: 'Sample ID', sampleProp: 'sampleId', dwc: 'materialSampleID', mixs: 'samp_name' },
  { label: 'Collection Date & Time', sampleProp: 'scannedAt', dwc: 'eventDate', mixs: 'collection_date' },
  { label: 'Latitude', sampleProp: 'latitude', dwc: 'decimalLatitude', mixs: 'lat_lon' },
  { label: 'Longitude', sampleProp: 'longitude', dwc: 'decimalLongitude', mixs: 'lat_lon' },
  { label: 'GPS Accuracy (m)', sampleProp: 'gpsAccuracy', dwc: 'coordinateUncertaintyInMeters', mixs: 'misc_param' },
  { label: 'Geodetic Datum', sampleProp: 'geodeticDatum', dwc: 'geodeticDatum', mixs: '' },
  { label: 'Site Photo', sampleProp: 'photoFilename', dwc: 'associatedMedia', mixs: 'misc_param' },
]);

/**
 * Pick-list choices that were renamed: old stored text -> current text.
 * Stored values keep the old text until the sample is next saved.
 *
 * @type {Readonly<Record<string, string>>}
 */
export const CHOICE_ALIASES = Object.freeze({
  'Equipment Blank': 'Equipment (Filter) Blank',
});

/**
 * Returns the current text of a pick-list choice that may have been renamed.
 *
 * @param {string} value - Stored choice.
 * @returns {string} The new name of a renamed choice; any other value unchanged.
 * @example
 * resolveChoiceAlias('Equipment Blank'); // 'Equipment (Filter) Blank'
 */
export function resolveChoiceAlias(value) {
  return Object.prototype.hasOwnProperty.call(CHOICE_ALIASES, value) ? CHOICE_ALIASES[value] : value;
}

/**
 * Replaces renamed choices in a field's pick list, keeping the order and
 * dropping repeats.
 *
 * @param {FieldDef} field - Field as stored on the project.
 * @returns {FieldDef} The same field when it has no options; otherwise a copy with current choice names.
 */
function withCurrentOptions(field) {
  if (!Array.isArray(field.options)) return field;
  return { ...field, options: [...new Set(field.options.map(resolveChoiceAlias))] };
}

/**
 * The last choice of every pick list. Choosing it opens a text box; the
 * typed text, never this word, is the stored value.
 */
export const OTHER_CHOICE = 'Other';

/**
 * Lists the choices a pick list shows above Other.
 *
 * @param {ReadonlyArray<string>|undefined} options - The field's stored options.
 * @returns {string[]} The options in order, each once, without any "Other"
 *   (any case, spaces around it ignored). Empty when there are no options.
 * @remarks Some fields (Filter, imported templates) list Other in their
 * options. The pick list adds Other itself, always last, so it is dropped here.
 * @example
 * listedChoices(['0.8 µm MCE', 'Other']); // ['0.8 µm MCE']
 */
export function listedChoices(options) {
  const other = OTHER_CHOICE.toLowerCase();
  return [...new Set((options ?? []).filter((o) => o.trim().toLowerCase() !== other))];
}

/** Message shown when a location is not written as "Country: Region". */
const GEO_LOC_NAME_MESSAGE = 'Write it as "Country: Region", for example "Canada: Ontario, Lake Opinicon".';

/**
 * Value checks for each FieldFormat.
 *
 * @type {Readonly<Record<FieldFormat, { pattern: RegExp, message: string }>>}
 * @remarks geo_loc_name follows MIxS geo_loc_name (MIXS:0000010): a country
 * or sea name, a colon, then the region and optional place, with no second colon.
 */
export const FIELD_FORMATS = Object.freeze({
  geo_loc_name: { pattern: /^[^:]*\p{L}[^:]*:\s*[^:\s][^:]*$/u, message: GEO_LOC_NAME_MESSAGE },
});

/**
 * Lists the fields whose typed value does not have the field's format.
 *
 * @param {FieldDef[]} fields - Project fields.
 * @param {Record<string, string>} metadata - Values keyed by field key.
 * @returns {FormatProblem[]} One entry per bad value, in field order. Empty when all values fit.
 * @remarks Blank values are not checked here: missingRequired reports them.
 * Fields with no format, or an unknown one, are never reported.
 * @example
 * formatProblems([{ key: 'site', label: 'Location', type: 'text', status: 'required', format: 'geo_loc_name' }],
 *   { site: 'Lake Opinicon' }); // [{ key: 'site', label: 'Location', message: 'Write it as ...' }]
 */
export function formatProblems(fields, metadata) {
  return fields
    .filter((f) => {
      const rule = f.format && Object.prototype.hasOwnProperty.call(FIELD_FORMATS, f.format) ? FIELD_FORMATS[f.format] : null;
      const value = String(metadata[f.key] ?? '').trim();
      return rule !== null && value !== '' && !rule.pattern.test(value);
    })
    .map((f) => ({ key: f.key, label: f.label, message: FIELD_FORMATS[f.format].message }));
}

/** Characters that separate entries of the misc_param export column. */
const MISC_PARAM_SEPARATORS = /[;|]/;

/**
 * Checks a custom field name typed in the project form.
 *
 * @param {string} name - Field name.
 * @returns {string|null} A message saying what to change, or null when the name is fine.
 * @remarks Custom fields are exported in the misc_param column as
 * "name;value | name;value", so a name with ";" or "|" would split wrongly.
 * @example
 * fieldNameProblem('Ice; depth'); // 'Field names cannot contain ";" or "|". Use "-" or "/" instead.'
 */
export function fieldNameProblem(name) {
  return MISC_PARAM_SEPARATORS.test(name) ? 'Field names cannot contain ";" or "|". Use "-" or "/" instead.' : null;
}

/**
 * Returns a project's schema, converting v1 (content-string) projects on read.
 *
 * @param {{ content?: string, title?: string, templateId?: string|null, fields?: FieldDef[] }} project - A stored project record.
 * @returns {ProjectSchema} Title, template id, and field definitions.
 * @remarks v1 fields use their name as both key and label, so existing
 * sample.metadata (keyed by name) matches with no data migration. The project
 * is written in v2 form the next time it is saved. Renamed pick-list choices
 * (CHOICE_ALIASES) are returned under their current name.
 * @example
 * projectSchema({ content: 'River\nSite' }).fields[0]; // { key: 'Site', label: 'Site', type: 'text', status: 'optional' }
 */
export function projectSchema(project) {
  if (Array.isArray(project.fields)) {
    return {
      title: project.title ?? '',
      templateId: project.templateId ?? null,
      fields: project.fields.map(withCurrentOptions),
    };
  }
  const { title, fields } = parseProject(project.content ?? '');
  return {
    title,
    templateId: null,
    fields: fields.map((f) => ({ key: f.name, label: f.name, type: f.type, status: 'optional' })),
  };
}

/**
 * Creates a user-defined optional field with a fresh stable key.
 *
 * @param {string} label - Display label typed by the user.
 * @param {FieldType} [type='text'] - Input type.
 * @returns {FieldDef} The new field definition.
 * @example
 * createCustomField('Water Colour'); // { key: 'custom_1a2b3c4d', label: 'Water Colour', type: 'text', status: 'optional' }
 */
export function createCustomField(label, type = 'text') {
  return {
    key: `custom_${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`,
    label,
    type,
    status: 'optional',
  };
}

/**
 * Lists the labels of required fields that are blank and QA/QC boxes that are unchecked.
 *
 * @param {FieldDef[]} fields - Project fields.
 * @param {Record<string, string>} metadata - Values keyed by field key.
 * @returns {string[]} Labels of fields that block saving, in field order. Empty when complete.
 * @remarks A value is blank when it is missing or only whitespace. A checkbox
 * counts as checked only when its value is the string 'true'.
 * @example
 * missingRequired([{ key: 'a', label: 'A', type: 'text', status: 'required' }], { a: '' }); // ['A']
 */
export function missingRequired(fields, metadata) {
  return fields
    .filter((f) => {
      const value = String(metadata[f.key] ?? '').trim();
      if (f.status === 'qaqc') return value !== 'true';
      if (f.status === 'required') return f.type === 'checkbox' ? value !== 'true' : value === '';
      return false;
    })
    .map((f) => f.label);
}
