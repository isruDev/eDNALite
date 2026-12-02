// Built-in project templates: the Aquatic and Organismal presets, and the
// one-tap sample project.
import {
  ENV_BROAD_SCALE_OPTIONS, ENV_LOCAL_SCALE_OPTIONS, STORAGE_SOLUTIONS, STORAGE_TEMPERATURES, STORAGE_DEVICES,
} from './vocabularies.js';

/**
 * A project that is created in one tap, in the v1 content format.
 *
 * @typedef {{ name: string, content: string }} ProjectTemplate
 */

/**
 * @typedef {Object} Preset
 * @property {'aquatic'|'organismal'} id - Stable preset id stored on projects as templateId.
 * @property {string} name - Picker label.
 * @property {string} description - One-line picker description.
 * @property {import('./field-model.js').FieldDef[]} fields - Metadata fields (locked
 *   built-ins are not listed; see BUILTIN_FIELDS).
 */

/**
 * Builds a field definition. Shorthand for the preset tables below.
 *
 * @param {string} key - Stable storage key (js/export-terms.js maps it to export columns).
 * @param {string} label - UI label (must match docs/eDNALite_Templates.md).
 * @param {import('./field-model.js').FieldType} type - Input type.
 * @param {import('./field-model.js').FieldStatus} status - Required / QA/QC / optional.
 * @param {string} dwc - Darwin Core term the export writes ('' when none).
 * @param {string} mixs - MIxS v7.0.1 term the export writes ('misc_param' when MIxS has none).
 * @param {{ options?: ReadonlyArray<string>, unit?: string, format?: import('./field-model.js').FieldFormat }} [extra] - Choices, unit, or format.
 * @returns {import('./field-model.js').FieldDef} The field definition; a blank
 *   term is left out, as a missing unit is.
 */
function field(key, label, type, status, dwc, mixs, extra = {}) {
  const def = { key, label, type, status, ...extra };
  if (dwc) def.dwc = dwc;
  if (mixs) def.mixs = mixs;
  if (extra.options) def.options = [...extra.options];
  return def;
}

/**
 * Fields both presets share: the location (with its format check), the two
 * ENVO context fields, the three storage fields, and field notes.
 *
 * @type {Readonly<Record<string, import('./field-model.js').FieldDef>>}
 */
const SHARED = Object.freeze({
  site_name: field('site_name', 'Location (Country: Region, Site)', 'text', 'required', '', 'geo_loc_name',
    { format: 'geo_loc_name' }),
  env_broad_scale: field('env_broad_scale', 'Broad Environment (Biome)', 'choice', 'required', '', 'env_broad_scale',
    { options: ENV_BROAD_SCALE_OPTIONS }),
  env_local_scale: field('env_local_scale', 'Local Environment', 'choice', 'required', '', 'env_local_scale',
    { options: ENV_LOCAL_SCALE_OPTIONS }),
  samp_store_sol: field('samp_store_sol', 'Storage Solution', 'choice', 'required', '', 'samp_store_sol',
    { options: STORAGE_SOLUTIONS }),
  samp_store_temp: field('samp_store_temp', 'Storage Temperature', 'choice', 'required', '', 'samp_store_temp',
    { options: Object.keys(STORAGE_TEMPERATURES) }),
  samp_stor_device: field('samp_stor_device', 'Storage Container', 'choice', 'optional', '', 'samp_stor_device',
    { options: STORAGE_DEVICES }),
  field_notes: field('field_notes', 'Field Notes', 'text', 'optional', '', 'misc_param'),
});

/**
 * Pre-defined metadata templates. Source of truth: docs/eDNALite_Templates.md
 * (tests/template-presets.test.js fails if these drift from the document).
 *
 * @type {Readonly<Record<'aquatic'|'organismal', Preset>>}
 */
export const PRESETS = Object.freeze({
  aquatic: {
    id: 'aquatic',
    name: 'Aquatic eDNA',
    description: 'Water and sediment eDNA (FAIRe / MIxS / Darwin Core)',
    fields: [
      field('samplers', 'Sampler(s)', 'text', 'required', 'recordedBy', ''),
      SHARED.site_name,
      field('sample_type', 'Sample Type', 'choice', 'required', 'dynamicProperties', '',
        { options: ['Field Sample', 'Field Negative Control (Blank)', 'Equipment (Filter) Blank'] }),
      SHARED.env_broad_scale,
      SHARED.env_local_scale,
      field('env_medium', 'Environmental Medium', 'choice', 'required', 'preparations', 'env_medium',
        { options: ['Freshwater', 'Marine water', 'Estuarine', 'Sediment', 'Soil', 'Biofilm'] }),
      field('collection_method', 'Collection Method', 'choice', 'required', '', 'samp_collect_device',
        { options: ['Peristaltic pump', 'Syringe filtration', 'Surface grab', 'Passive sampler', 'Sediment core'] }),
      field('volume_filtered_ml', 'Volume Filtered (mL)', 'number', 'required', '', 'samp_vol_we_dna_ext',
        { unit: 'mL' }),
      field('filter', 'Filter Material & Pore Size', 'choice', 'required', '', 'size_frac / misc_param',
        { options: ['0.22 µm Sterivex (PES)', '0.45 µm Cellulose Nitrate', '0.8 µm MCE', '1.2 µm Glass Fiber', 'Other'] }),
      SHARED.samp_store_sol,
      SHARED.samp_store_temp,
      SHARED.samp_stor_device,
      field('water_temp_c', 'Water Temperature (°C)', 'number', 'optional', '', 'temp', { unit: '°C' }),
      field('ph', 'pH', 'number', 'optional', '', 'ph'),
      field('conductivity_us_cm', 'Conductivity (µS/cm)', 'number', 'optional', '', 'conduc', { unit: 'µS/cm' }),
      field('turbidity_ntu', 'Turbidity (NTU)', 'number', 'optional', '', 'turbidity', { unit: 'NTU' }),
      field('secchi_depth_m', 'Secchi Depth (m)', 'number', 'optional', '', 'misc_param', { unit: 'm' }),
      field('depth_m', 'Sampling Depth (m)', 'number', 'optional', '', 'depth', { unit: 'm' }),
      field('species_observed', 'Visual Species Observed', 'text', 'optional', '', 'misc_param'),
      SHARED.field_notes,
      field('qaqc_gloves_used', 'QA/QC: Sterile Gloves Worn?', 'checkbox', 'qaqc', '', 'misc_param'),
      field('qaqc_gear_decon', 'QA/QC: Gear Decontaminated?', 'checkbox', 'qaqc', '', 'misc_param'),
      field('qaqc_sample_sealed', 'QA/QC: Sample Sealed & Shaded?', 'checkbox', 'qaqc', '', 'misc_param'),
    ],
  },
  organismal: {
    id: 'organismal',
    name: 'Organismal / Tissue',
    description: 'Animal and plant tissue or voucher samples (Darwin Core / MIxS host)',
    fields: [
      field('collectors', 'Collector(s)', 'text', 'required', 'recordedBy', ''),
      SHARED.site_name,
      field('organism_group', 'Organism Group', 'choice', 'required', '', 'misc_param',
        { options: ['Animalia (Vertebrate)', 'Animalia (Invertebrate)', 'Plantae (Vascular)', 'Plantae (Bryophyte/Algae)', 'Fungi/Lichen'] }),
      field('taxon_id', 'Taxon / Provisional ID', 'text', 'required', '', 'specific_host'),
      field('host_tag_id', 'Individual / Host Tag ID', 'text', 'optional', '', 'host_subject_id'),
      SHARED.env_broad_scale,
      SHARED.env_local_scale,
      field('tissue', 'Tissue / Sample Material', 'choice', 'required', 'preparations', 'env_medium',
        { options: ['Leaf/Needle punch', 'Root/Rhizosphere', 'Bark/Cambium', 'Seed/Fruit', 'Mucosal/Skin swab', 'Fin/Toe/Ear clip', 'Blood', 'Feather/Hair', 'Fecal/Scat', 'Whole organism'] }),
      SHARED.samp_store_sol,
      SHARED.samp_store_temp,
      SHARED.samp_stor_device,
      field('sample_size', 'Sample Size / Quantity', 'text', 'optional', '', 'samp_size'),
      field('life_stage', 'Life Stage / Phenology', 'choice', 'optional', '', 'host_life_stage',
        { options: ['Adult', 'Juvenile/Larva', 'Seedling/Sapling', 'Vegetative', 'Flowering', 'Fruiting', 'Senescent/Dormant'] }),
      field('sex', 'Sex', 'choice', 'optional', '', 'host_sex / plant_sex',
        { options: ['Female', 'Male', 'Hermaphrodite', 'Monoecious', 'Dioecious', 'Indeterminate / N/A'] }),
      field('biometric', 'Biometric Measurement', 'text', 'optional', '', 'misc_param'),
      field('health', 'Health / Condition State', 'choice', 'optional', '', 'host_disease_stat',
        { options: ['Healthy/Asymptomatic', 'Lesions/Disease visible', 'Parasitized', 'Herbivory/Mechanical damage', 'Dead/Salvage'] }),
      field('voucher_id', 'Voucher ID / Catalog Link', 'text', 'optional', '', 'source_mat_id'),
      field('microhabitat', 'Microhabitat / Substrate', 'text', 'optional', '', 'misc_param'),
      SHARED.field_notes,
      field('qaqc_gloves_used', 'QA/QC: Fresh Gloves Worn?', 'checkbox', 'qaqc', '', 'misc_param'),
      field('qaqc_tools_sterilized', 'QA/QC: Tools Sterilized?', 'checkbox', 'qaqc', '', 'misc_param'),
    ],
  },
});

/**
 * Pre-defined project templates for one-tap creation.
 * Each template has a name and a pre-serialized content string
 * ready to pass directly to createProject().
 *
 * @type {ProjectTemplate[]}
 */
export const TEMPLATES = [
  {
    name: 'Sample Project',
    content: [
      'Sample Project',
      'Samplers',
      'pH',
      'Conductivity',
      'Water Temperature',
      'Turbidity',
      'Site depth',
      'Filtration Volume',
      'Site Description',
      '[checkbox]Sample Collected Before Measurements?',
      '[checkbox]Field Blank Used?',
      '[checkbox]Filtration Blank Used?',
      '[checkbox]Waders Bleached?',
      '[checkbox]Fresh Gloves Used?',
    ].join('\n'),
  },
];
