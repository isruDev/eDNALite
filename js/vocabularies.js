// Controlled vocabularies for the MIxS environment fields: short pick lists of
// ENVO terms written in the MIxS form "term label [ENVO:id]".
//
// Every id below was checked in the EBI OLS4 ENVO ontology on 2026-12-02
// (https://www.ebi.ac.uk/ols4/ontologies/envo): label matches, term not
// obsolete, and every broad-scale term is a subclass of biome [ENVO:00000428].

/**
 * Choices for env_broad_scale (MIXS:0000012): the biome the sample came from.
 *
 * @type {ReadonlyArray<string>}
 */
export const ENV_BROAD_SCALE_OPTIONS = Object.freeze([
  'freshwater lake biome [ENVO:01000252]',
  'freshwater river biome [ENVO:01000253]',
  'freshwater biome [ENVO:00000873]',
  'estuarine biome [ENVO:01000020]',
  'marine biome [ENVO:00000447]',
  'temperate broadleaf forest biome [ENVO:01000202]',
  'temperate coniferous forest biome [ENVO:01000211]',
  'temperate grassland biome [ENVO:01000193]',
  'tundra biome [ENVO:01000180]',
  'cropland biome [ENVO:01000245]',
  'urban biome [ENVO:01000249]',
  'terrestrial biome [ENVO:00000446]',
]);

/**
 * Choices for env_local_scale (MIXS:0000013): the feature next to the sample
 * that most affects it.
 *
 * @type {ReadonlyArray<string>}
 */
export const ENV_LOCAL_SCALE_OPTIONS = Object.freeze([
  'lake [ENVO:00000020]',
  'pond [ENVO:00000033]',
  'reservoir [ENVO:00000025]',
  'river [ENVO:00000022]',
  'stream [ENVO:00000023]',
  'spring [ENVO:00000027]',
  'ditch [ENVO:00000037]',
  'marsh [ENVO:00000035]',
  'peatland [ENVO:00000044]',
  'estuary [ENVO:00000045]',
  'lagoon [ENVO:00000038]',
  'intertidal zone [ENVO:00000316]',
  'mudflat [ENVO:00000192]',
  'sea coast [ENVO:00000303]',
  'harbour [ENVO:00000463]',
  'forest floor [ENVO:01001582]',
  'agricultural field [ENVO:00000114]',
]);

/**
 * env_medium (MIXS:0000014) value for each Environmental Medium choice of the
 * Aquatic preset. The app shows the short choice; the export writes the term.
 *
 * @type {Readonly<Record<string, string>>}
 */
export const ENV_MEDIUM_TERMS = Object.freeze({
  Freshwater: 'fresh water [ENVO:00002011]',
  'Marine water': 'ocean water [ENVO:00002149]',
  Estuarine: 'estuarine water [ENVO:01000301]',
  Sediment: 'sediment [ENVO:00002007]',
  Soil: 'soil [ENVO:00001998]',
  Biofilm: 'biofilm [ENVO:00002034]',
});

/**
 * samp_store_temp (MIXS:0000110) value for each Storage Temperature choice.
 * MIxS wants "{float} degree Celsius"; room temperature has no fixed number.
 *
 * @type {Readonly<Record<string, string>>}
 */
export const STORAGE_TEMPERATURES = Object.freeze({
  'Room temp (no cooling)': 'ambient temperature',
  '4 °C (ice / fridge)': '4 degree Celsius',
  '-20 °C (freezer)': '-20 degree Celsius',
  '-80 °C (deep freezer)': '-80 degree Celsius',
  '-196 °C (liquid N2)': '-196 degree Celsius',
});

/**
 * Choices for samp_store_sol (MIXS:0001317): what the sample was kept in.
 *
 * @type {ReadonlyArray<string>}
 */
export const STORAGE_SOLUTIONS = Object.freeze([
  'None', '95% Ethanol', "Longmire's buffer", 'ATL buffer', 'RNAlater', 'Silica desiccant (dry)',
]);

/**
 * Choices for samp_stor_device (MIXS:0001228): the container the sample was kept in.
 *
 * @type {ReadonlyArray<string>}
 */
export const STORAGE_DEVICES = Object.freeze([
  'Cryovial / tube', 'Sterivex housing', 'Zip-lock bag', 'Envelope', 'FTA card', 'Herbarium sheet (pressed)',
]);

/** An ontology id at the end of a choice, e.g. " [ENVO:01000252]". */
const TERM_ID_SUFFIX = / \[[A-Z]+:\d+\]$/;

/**
 * Returns the text a pick list shows for a stored choice.
 *
 * @param {string} value - Stored choice, for example "lake [ENVO:00000020]".
 * @returns {string} The choice without a trailing ontology id; other choices unchanged.
 * @remarks The stored value keeps the id, so the export writes the full MIxS
 * term; the phone screen shows only the words.
 * @example
 * optionText('lake [ENVO:00000020]'); // 'lake'
 * optionText('Field Sample'); // 'Field Sample'
 */
export function optionText(value) {
  return value.replace(TERM_ID_SUFFIX, '');
}
