# eDNALite export data dictionary

This file explains every column of an eDNALite export (the CSV file and the `samples` table of the SQLite file have the same columns). Column names are MIxS v7.0.1 terms, or Darwin Core (DwC) terms where noted. The test `tests/data-dictionary.test.js` fails when this file and the export code differ.

Rules that apply to every column:

- An empty cell means the value was not recorded (or, for derived columns, cannot be worked out).
- Every column is text. Numbers are written as typed in the app, with a decimal point.
- Units: measurement columns write the number and the unit in words, for example `1000 milliliter`. A value that is not a plain number (for example `about 2`) is written as typed, without a unit.
- Only columns that the project fills appear in its export, except the columns marked "every export".
- `|` is reserved by the app. The only `|` characters in an export are the ` | ` separators between `misc_param` entries. A `|` (U+007C) or full-width `｜` (U+FF5C) that enters the app by any route (typing, paste, drop, autocorrect, text replacement, dictation, autofill, a scanned code, a template file, a restored draft) is replaced by `/` in the field, and the app shows "| is reserved by the app. Used / instead." under the field. Every save into the phone's storage applies the same rule, and every export writes `|` and `｜` as `/` in every cell (also data saved before the rule) and leaves both out of file names.
- When two fields of a project fill the same column (for example Sampler(s) and Collector(s) both fill `recordedBy`), their values are joined with `; `.
- This file covers exports. A backup (More > Back up all data) is a different file: it keeps every project and sample as the app stores them, so it can be restored on another phone. See "Back up and move your data" in the README.
- Sources: MIxS v7.0.1 (https://github.com/GenomicsStandardsConsortium/mixs, tag v7.0.1); Darwin Core term list (https://dwc.tdwg.org/terms/); ENVO terms checked in EBI OLS (https://www.ebi.ac.uk/ols4/ontologies/envo) on 2026-12-02.

## Columns

| Column | Meaning | Standard | Term page | Format and unit | Example |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `samp_name` | The ID on the sample tube or filter, scanned or typed. Every export. | MIxS MIXS:0001107 | https://genomicsstandardsconsortium.github.io/mixs/0001107/ | text | `LO-001` |
| `project_name` | The name of the eDNALite project the sample belongs to. Every export. | MIxS MIXS:0000092 | https://genomicsstandardsconsortium.github.io/mixs/0000092/ | text | `Lake Opinicon eDNA 2026` |
| `collection_date` | Date and local time the sample was taken, with the offset from UTC. Every export. | MIxS MIXS:0000011 | https://genomicsstandardsconsortium.github.io/mixs/0000011/ | ISO 8601 `YYYY-MM-DDTHH:MM:SS±HH:MM`. The offset is the one the phone's time zone had when the sample was saved. Samples saved by older versions of the app have no stored offset: they get the offset the exporting phone's time zone has on that date. | `2026-06-12T09:14:00-04:00` |
| `lat_lon` | Where the sample was taken: latitude, a space, longitude, from the phone GPS. Empty without a GPS fix. Every export. | MIxS MIXS:0000009 | https://genomicsstandardsconsortium.github.io/mixs/0000009/ | decimal degrees, at most 8 decimals, WGS84 | `44.565312 -76.324701` |
| `geodeticDatum` | The coordinate system of `lat_lon`. Empty without a GPS fix. Every export. | Darwin Core dwc:geodeticDatum | http://rs.tdwg.org/dwc/terms/geodeticDatum | always `WGS84` | `WGS84` |
| `recordedBy` | The people who took the sample (Sampler(s) or Collector(s)). | Darwin Core dwc:recordedBy | http://rs.tdwg.org/dwc/terms/recordedBy | text, as typed | `LS, AT` |
| `geo_loc_name` | Where the sample was taken, in words: country, region, then the site. | MIxS MIXS:0000010 | https://genomicsstandardsconsortium.github.io/mixs/0000010/ | `Country: Region, Site`. New projects check this form before saving; older projects may hold free text. | `Canada: Ontario, Lake Opinicon` |
| `env_broad_scale` | The biome the sample came from. | MIxS MIXS:0000012 | https://genomicsstandardsconsortium.github.io/mixs/0000012/ | ENVO term `label [ENVO:id]`, from a pick list | `freshwater lake biome [ENVO:01000252]` |
| `env_local_scale` | The feature next to the sample that most affects it, for example the lake or stream. | MIxS MIXS:0000013 | https://genomicsstandardsconsortium.github.io/mixs/0000013/ | ENVO term `label [ENVO:id]`, from a pick list | `lake [ENVO:00000020]` |
| `env_medium` | The material around the sample. Aquatic: the ENVO term for the Environmental Medium choice. Organismal: the tissue or material sampled, as chosen in the app. | MIxS MIXS:0000014 | https://genomicsstandardsconsortium.github.io/mixs/0000014/ | Aquatic: ENVO term `label [ENVO:id]`. Organismal: text (not an ontology term). | `fresh water [ENVO:00002011]`, `Blood` |
| `preparations` | The kind of sample, worked out by the app: water eDNA, sediment eDNA, other eDNA, or tissue. Every export. | Darwin Core dwc:preparations | http://rs.tdwg.org/dwc/terms/preparations | `aquatic_eDNA` (Freshwater, Marine water, Estuarine), `sed_eDNA` (Sediment), `other_eDNA` (Soil, Biofilm, or a medium typed after Other), `tissue` (Organismal projects); empty when no medium was recorded | `aquatic_eDNA` |
| `dynamicProperties` | Whether the row is a real sample or a negative control, worked out from Sample Type. Every export. | Darwin Core dwc:dynamicProperties | http://rs.tdwg.org/dwc/terms/dynamicProperties | JSON: `{"sample_type": "sample"}`, `{"sample_type": "field negative control"}` (Field Negative Control), `{"sample_type": "filter negative control"}` (Equipment (Filter) Blank, also the old choice Equipment Blank). Organismal: always sample. | `{"sample_type": "sample"}` |
| `samp_collect_device` | The device or method used to take the sample. | MIxS MIXS:0000002 | https://genomicsstandardsconsortium.github.io/mixs/0000002/ | text, from a pick list | `Peristaltic pump` |
| `samp_vol_we_dna_ext` | How much water went through the filter. | MIxS MIXS:0000111 | https://genomicsstandardsconsortium.github.io/mixs/0000111/ | number + `milliliter` | `1000 milliliter` |
| `size_frac` | The pore size of the filter. The filter material is in `misc_param`. | MIxS MIXS:0000017 | https://genomicsstandardsconsortium.github.io/mixs/0000017/ | number + `micrometer`; empty when the filter was typed after Other | `0.22 micrometer` |
| `samp_store_sol` | The liquid or drying agent the sample was kept in. | MIxS MIXS:0001317 | https://genomicsstandardsconsortium.github.io/mixs/0001317/ | text, from a pick list; `none` when kept dry with nothing added | `95% Ethanol` |
| `samp_store_temp` | The temperature the sample was kept at. | MIxS MIXS:0000110 | https://genomicsstandardsconsortium.github.io/mixs/0000110/ | number + `degree Celsius`; `ambient temperature` for Room temp (no cooling) | `-20 degree Celsius` |
| `samp_stor_device` | The container the sample was kept in. | MIxS MIXS:0001228 | https://genomicsstandardsconsortium.github.io/mixs/0001228/ | text, from a pick list | `Cryovial / tube` |
| `temp` | Water temperature when the sample was taken. | MIxS MIXS:0000113 | https://genomicsstandardsconsortium.github.io/mixs/0000113/ | number + `degree Celsius` | `18.4 degree Celsius` |
| `ph` | Water pH when the sample was taken. | MIxS MIXS:0001001 | https://genomicsstandardsconsortium.github.io/mixs/0001001/ | number, no unit | `7.9` |
| `conduc` | Water electrical conductivity when the sample was taken. | MIxS MIXS:0000692 | https://genomicsstandardsconsortium.github.io/mixs/0000692/ | number + `microSiemens per centimeter` (as measured; MIxS prefers milliSiemens, no conversion is made) | `182 microSiemens per centimeter` |
| `turbidity` | How cloudy the water was, measured with a turbidity meter. | MIxS MIXS:0000191 | https://genomicsstandardsconsortium.github.io/mixs/0000191/ | number + `nephelometric turbidity units` | `2.1 nephelometric turbidity units` |
| `depth` | How far below the surface the sample was taken. | MIxS MIXS:0000018 | https://genomicsstandardsconsortium.github.io/mixs/0000018/ | number + `meter` | `0.5 meter` |
| `specific_host` | The scientific name of the organism sampled (a field ID may be provisional). | MIxS MIXS:0000029 | https://genomicsstandardsconsortium.github.io/mixs/0000029/ | text, as typed | `Chrysemys picta` |
| `host_subject_id` | The tag or band number of the individual organism or plant. | MIxS MIXS:0000861 | https://genomicsstandardsconsortium.github.io/mixs/0000861/ | text, as typed | `PT-0142` |
| `samp_size` | How much material was collected. | MIxS MIXS:0000001 | https://genomicsstandardsconsortium.github.io/mixs/0000001/ | text with the unit as typed | `4 punches` |
| `host_life_stage` | The life stage or growth stage of the organism. | MIxS MIXS:0000251 | https://genomicsstandardsconsortium.github.io/mixs/0000251/ | text, from a pick list | `Adult` |
| `host_sex` | The sex of the organism sampled. | MIxS MIXS:0000811 | https://genomicsstandardsconsortium.github.io/mixs/0000811/ | `female`, `male`, `hermaphrodite`, or `undeclared` (Indeterminate / N/A) | `female` |
| `plant_sex` | The sex type of a plant (only for the choices Monoecious and Dioecious). | MIxS MIXS:0001059 | https://genomicsstandardsconsortium.github.io/mixs/0001059/ | `Monoecious` or `Dioecious` | `Monoecious` |
| `host_disease_stat` | The visible health or disease state of the organism. | MIxS MIXS:0000031 | https://genomicsstandardsconsortium.github.io/mixs/0000031/ | text, from a pick list | `Healthy/Asymptomatic` |
| `source_mat_id` | The museum or herbarium voucher ID for the specimen. | MIxS MIXS:0000026 | https://genomicsstandardsconsortium.github.io/mixs/0000026/ | text, as typed | `QUBS-H-2291` |
| `misc_param` | Every value that has no MIxS term, in one cell. Every export. | MIxS MIXS:0000752 | https://genomicsstandardsconsortium.github.io/mixs/0000752/ | entries `name;value unit` joined with ` \| ` (the only `\|` in an export). Inside a name or value, `\|` and `｜` are written as `/`; inside a name, `;` is also written as `,`. A value may hold `;`, so split on ` \| `, then each entry on its first `;`. The unit is part of the value (typed by the user for custom fields). | `GPS accuracy;4.8 m \| Secchi depth;3.5 m` |
| `edit_log` | Every change made to the sample after it was first saved. Every export. | eDNALite | - | `time field: old -> new`, joined with `; `; time in UTC | `2026-06-12T15:40:00.000Z pH: 7.6 -> 7.9` |

## misc_param entries

Names written before the `;` of a `misc_param` entry. Custom fields, QA/QC checkboxes, fields of projects made before templates, and the old combined field "Turbidity (NTU) / Secchi (m)" use the field's name as shown in the app.

| Name | Meaning | Value |
| :--- | :--- | :--- |
| `GPS accuracy` | Horizontal accuracy the phone reported for the GPS fix (no MIxS term). | number + `m` |
| `Site photo` | File name of the site or specimen photo saved on the phone. | file name |
| `Filter material` | The filter material (the pore size is in `size_frac`). | `Sterivex (PES)`, `Cellulose Nitrate`, `MCE`, `Glass Fiber`, or the text typed after Other |
| `Secchi depth` | Secchi disk depth (no MIxS term). | number + `m` |
| `Visual species observed` | Animals or plants seen at the site when sampling. | text |
| `Field notes` | Anything else recorded at the site. | text |
| `Organism group` | The broad group of the organism sampled. | text, from a pick list |
| `Biometric measurement` | A body or plant measurement, with what was measured and its unit. | text, as typed |
| `Microhabitat` | The microhabitat or substrate where the organism was found. | text, as typed |
| `Preservation` | An old single Preservation choice that is not in the table below. | text |
| QA/QC checkbox names, for example `QA/QC: Sterile Gloves Worn?` | The QA/QC check was done. | `true` |
| custom field names | A field the project added. | as typed, unit included |

## Text typed after Other

Every pick list in the app ends with Other. Choosing Other opens a "Type the value" box; the typed text is stored, never the word Other. The typed text is not checked against any MIxS or Darwin Core vocabulary, so a cell holding it may not be compliant. Each preset pick list writes typed text as below (`|` and `｜` are written as `/`, as everywhere). Custom pick lists go to `misc_param` under the field name, as their listed choices do.

| Field | Columns | Typed text |
| :--- | :--- | :--- |
| `Sample Type` | dynamicProperties | `{"sample_type": "<typed text>"}` |
| `Broad Environment (Biome)` | env_broad_scale | as typed (no ENVO id) |
| `Local Environment` | env_local_scale | as typed (no ENVO id) |
| `Environmental Medium` | env_medium, preparations | `env_medium` as typed (no ENVO id); `preparations` is `other_eDNA` |
| `Collection Method` | samp_collect_device | as typed |
| `Filter Material & Pore Size` | misc_param (Filter material) | `Filter material;<typed text>`; `size_frac` stays empty |
| `Storage Solution` | samp_store_sol | as typed |
| `Storage Temperature` | samp_store_temp | as typed (no conversion to `degree Celsius`) |
| `Storage Container` | samp_stor_device | as typed |
| `Organism Group` | misc_param (Organism group) | `Organism group;<typed text>` |
| `Tissue / Sample Material` | env_medium | as typed |
| `Life Stage / Phenology` | host_life_stage | as typed |
| `Sex` | host_sex | as typed; never `plant_sex` (only Monoecious and Dioecious go there) |
| `Health / Condition State` | host_disease_stat | as typed |

## Old Preservation choices

Projects created before v2.0 have one Preservation field. The export splits its choices into the three storage columns. `-` leaves that column empty. When a sample also has the new storage fields, their values win.

| Old choice | samp_store_sol | samp_store_temp | samp_stor_device |
| :--- | :--- | :--- | :--- |
| `Cold chain / Ice (4°C)` | - | `4 degree Celsius` | - |
| `Frozen (-20°C)` | - | `-20 degree Celsius` | - |
| `95% Ethanol` | `95% Ethanol` | - | - |
| `Longmire's buffer` | `Longmire's buffer` | - | - |
| `ATL buffer` | `ATL buffer` | - | - |
| `Silica desiccant` | `Silica desiccant (dry)` | - | - |
| `95% Ethanol (Cryovial)` | `95% Ethanol` | - | `Cryovial / tube` |
| `RNAlater (Cryovial)` | `RNAlater` | - | `Cryovial / tube` |
| `Silica desiccant (Zip-lock/Envelope)` | `Silica desiccant (dry)` | - | `Zip-lock bag or envelope` |
| `Liquid N2 / Flash frozen` | - | `-196 degree Celsius` | - |
| `FTA Card` | - | - | `FTA card` |
| `Pressed voucher` | - | - | `Herbarium sheet (pressed)` |
