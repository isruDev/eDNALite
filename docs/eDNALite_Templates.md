# eDNALite metadata templates

This file lists the two built-in templates, field by field. It is the source of truth for `js/templates.js`. The test `tests/template-presets.test.js` fails when a label, a status, a pick list, a checkbox or numeric data type, or a Darwin Core or MIxS term in the code differs from a table below.

How to read the tables:

- **Data Type.** `Text` is a text input. `Numeric` is a text input with a decimal keypad; the app stores the value as typed. `Controlled Vocabulary` is a pick list of the values in the last column. `Boolean (Checkbox)` is a checkbox stored as `true` or `false`. `Text / Numeric` is a text input.
- **Status.** `Required` fields must have a value, and `Required (QA/QC)` boxes must be checked, before the app saves a sample. `Optional` fields can stay empty. The app records `Required (Locked)` rows for every sample; you cannot turn them off. The app offers the photo row for every sample; you can skip it. You can turn off all other rows for a project.
- **Darwin Core / MIxS term.** The export column (CSV header and SQLite column) that the field fills. Terms are MIxS v7.0.1 slot names, or Darwin Core (DwC) term names where the export uses DwC. `misc_param` means MIxS has no term for the field: the value goes into the one `misc_param` column as `name;value unit`. `-` means no term in that standard. [data-dictionary.md](data-dictionary.md) explains every export column; [term-verification.md](term-verification.md) compares the terms with the published standards.
- **Pick lists with ENVO terms.** Broad Environment and Local Environment store the MIxS form `term label [ENVO:id]`. The phone shows only the term label. Every id was checked in the EBI OLS ENVO ontology on 2026-12-02.
- **Location.** The app checks the `Country: Region, Site` form (MIxS `geo_loc_name`) before it saves a sample, and says what to fix.

How the app records the locked rows:

| Row | In the app | Export column (CSV / SQLite) |
| :--- | :--- | :--- |
| Sample ID | Scanned QR code or barcode, or typed | `samp_name` |
| Collection Date & Time | Device clock, local time, `YYYY-MM-DDTHH:MM` | `collection_date`, as local time with seconds and UTC offset (`2026-06-12T09:14:00-04:00`). The offset is the one stored with the sample when it was saved; older samples get the exporting device's time zone on that date. |
| Latitude, Longitude | Device GPS, decimal degrees; empty when a sample is saved without a GPS fix (a position reading) | `lat_lon` (`44.565312 -76.324701`) |
| GPS Accuracy (m) | Horizontal accuracy reported by the device | `misc_param` entry `GPS accuracy;4.8 m` |
| Geodetic Datum | Not stored. Device GPS coordinates are WGS84. | `geodeticDatum` (DwC), `WGS84` when `lat_lon` has a value |
| Site Photo | Optional. The app stores the filename only; the image is saved to the device as a file. | `misc_param` entry `Site photo;<filename>` |

Columns the app derives (no form field):

| Column | Value |
| :--- | :--- |
| `preparations` (DwC) | From Environmental Medium: Freshwater, Marine water, Estuarine -> `aquatic_eDNA`; Sediment -> `sed_eDNA`; Soil, Biofilm -> `other_eDNA`. Organismal projects: always `tissue`. |
| `dynamicProperties` (DwC) | From Sample Type: `{"sample_type": "sample"}`, `{"sample_type": "field negative control"}`, or `{"sample_type": "filter negative control"}`. Organismal projects: always `{"sample_type": "sample"}`. |

### Table A: FAIRe / MIxS / DwC Aquatic eDNA Template

| eDNALite UI Label | Data Type | Status | Darwin Core (DwC) Term | MIxS v7.0.1 Term | Description / Controlled Vocabulary / Units |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Sample ID** | Text (QR / Manual) | Required (Locked) | - | `samp_name` | Unique alphanumeric identifier affixed to the sample container or filter housing. |
| **Collection Date & Time** | Datetime (Auto) | Required (Locked) | - | `collection_date` | Local date and time. Export adds seconds and the UTC offset. |
| **Latitude** | Numeric (Auto GPS) | Required (Locked) | - | `lat_lon` | Latitude in decimal degrees (WGS84). |
| **Longitude** | Numeric (Auto GPS) | Required (Locked) | - | `lat_lon` | Longitude in decimal degrees (WGS84). |
| **GPS Accuracy (m)** | Numeric (Auto GPS) | Required (Locked) | - | `misc_param` | Horizontal GPS accuracy estimate in meters (warns if >15 m). MIxS has no uncertainty term. |
| **Geodetic Datum** | Text (Auto Default) | Required (Locked) | `geodeticDatum` | - | Always `WGS84`, the datum of device GPS. |
| **Sampler(s)** | Text | Required | `recordedBy` | - | Name(s) or initials of personnel collecting the sample. MIxS has no collector term. |
| **Location (Country: Region, Site)** | Text | Required | - | `geo_loc_name` | Country, colon, region, then the site, e.g. `Canada: Ontario, Lake Opinicon`. Checked before saving. |
| **Sample Type** | Controlled Vocabulary | Required | `dynamicProperties` | - | `Field Sample`, `Field Negative Control (Blank)`, `Equipment (Filter) Blank`. Samples saved with the old choice "Equipment Blank" read as Equipment (Filter) Blank. |
| **Broad Environment (Biome)** | Controlled Vocabulary | Required | - | `env_broad_scale` | `freshwater lake biome [ENVO:01000252]`, `freshwater river biome [ENVO:01000253]`, `freshwater biome [ENVO:00000873]`, `estuarine biome [ENVO:01000020]`, `marine biome [ENVO:00000447]`, `temperate broadleaf forest biome [ENVO:01000202]`, `temperate coniferous forest biome [ENVO:01000211]`, `temperate grassland biome [ENVO:01000193]`, `tundra biome [ENVO:01000180]`, `cropland biome [ENVO:01000245]`, `urban biome [ENVO:01000249]`, `terrestrial biome [ENVO:00000446]`. |
| **Local Environment** | Controlled Vocabulary | Required | - | `env_local_scale` | `lake [ENVO:00000020]`, `pond [ENVO:00000033]`, `reservoir [ENVO:00000025]`, `river [ENVO:00000022]`, `stream [ENVO:00000023]`, `spring [ENVO:00000027]`, `ditch [ENVO:00000037]`, `marsh [ENVO:00000035]`, `peatland [ENVO:00000044]`, `estuary [ENVO:00000045]`, `lagoon [ENVO:00000038]`, `intertidal zone [ENVO:00000316]`, `mudflat [ENVO:00000192]`, `sea coast [ENVO:00000303]`, `harbour [ENVO:00000463]`, `forest floor [ENVO:01001582]`, `agricultural field [ENVO:00000114]`. |
| **Environmental Medium** | Controlled Vocabulary | Required | `preparations` | `env_medium` | `Freshwater`, `Marine water`, `Estuarine`, `Sediment`, `Soil`, `Biofilm`. Exported as the ENVO material (e.g. fresh water [ENVO:00002011]); also sets preparations. |
| **Collection Method** | Controlled Vocabulary | Required | - | `samp_collect_device` | `Peristaltic pump`, `Syringe filtration`, `Surface grab`, `Passive sampler`, `Sediment core`. |
| **Volume Filtered (mL)** | Numeric | Required | - | `samp_vol_we_dna_ext` | Total volume of water passed through the filter, exported as e.g. 1000 milliliter. |
| **Filter Material & Pore Size** | Controlled Vocabulary | Required | - | `size_frac` / `misc_param` | `0.22 µm Sterivex (PES)`, `0.45 µm Cellulose Nitrate`, `0.8 µm MCE`, `1.2 µm Glass Fiber`, `Other`. Pore size goes to size_frac (0.22 micrometer); material to misc_param. |
| **Storage Solution** | Controlled Vocabulary | Required | - | `samp_store_sol` | `None`, `95% Ethanol`, `Longmire's buffer`, `ATL buffer`, `RNAlater`, `Silica desiccant (dry)`. |
| **Storage Temperature** | Controlled Vocabulary | Required | - | `samp_store_temp` | `Room temp (no cooling)`, `4 °C (ice / fridge)`, `-20 °C (freezer)`, `-80 °C (deep freezer)`, `-196 °C (liquid N2)`. Exported as e.g. -20 degree Celsius. |
| **Storage Container** | Controlled Vocabulary | Optional | - | `samp_stor_device` | `Cryovial / tube`, `Sterivex housing`, `Zip-lock bag`, `Envelope`, `FTA card`, `Herbarium sheet (pressed)`. |
| **Water Temperature (°C)** | Numeric | Optional | - | `temp` | In-situ water temperature in degrees Celsius. |
| **pH** | Numeric | Optional | - | `ph` | In-situ water or soil pH (0.0 to 14.0). |
| **Conductivity (µS/cm)** | Numeric | Optional | - | `conduc` | Electrical conductivity in microsiemens per centimeter. |
| **Turbidity (NTU)** | Numeric | Optional | - | `turbidity` | Turbidity in nephelometric turbidity units. |
| **Secchi Depth (m)** | Numeric | Optional | - | `misc_param` | Secchi disk depth in meters. MIxS has no Secchi term. |
| **Sampling Depth (m)** | Numeric | Optional | - | `depth` | Depth below surface in meters. |
| **Visual Species Observed** | Text | Optional | - | `misc_param` | In-field visual observations of target or notable taxa at the time of sampling. |
| **Field Notes** | Text | Optional | - | `misc_param` | Anything else worth recording at the site. |
| **Site Photo** | Media (Image) | Optional | - | `misc_param` | Local image filename captured via device camera. |
| **QA/QC: Sterile Gloves Worn?** | Boolean (Checkbox) | Required (QA/QC) | - | `misc_param` | Confirms fresh nitrile/latex gloves were worn prior to handling. |
| **QA/QC: Gear Decontaminated?** | Boolean (Checkbox) | Required (QA/QC) | - | `misc_param` | Confirms filtration equipment/forceps were bleached or single-use. |
| **QA/QC: Sample Sealed & Shaded?** | Boolean (Checkbox) | Required (QA/QC) | - | `misc_param` | Confirms filter housing/container was sealed and protected from UV/heat. |

### Table B: Animal & Plant Organismal / Tissue Sampling Template (DwC & MIxS host terms)

| eDNALite UI Label | Data Type | Status | Darwin Core (DwC) Term | MIxS v7.0.1 Term | Description / Controlled Vocabulary / Units |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Sample ID** | Text (QR / Manual) | Required (Locked) | - | `samp_name` | Unique identifier affixed to the cryovial, zip-lock bag, or coin envelope. |
| **Collection Date & Time** | Datetime (Auto) | Required (Locked) | - | `collection_date` | Local date and time. Export adds seconds and the UTC offset. |
| **Latitude** | Numeric (Auto GPS) | Required (Locked) | - | `lat_lon` | Latitude in decimal degrees (WGS84). |
| **Longitude** | Numeric (Auto GPS) | Required (Locked) | - | `lat_lon` | Longitude in decimal degrees (WGS84). |
| **GPS Accuracy (m)** | Numeric (Auto GPS) | Required (Locked) | - | `misc_param` | Horizontal GPS accuracy estimate in meters (warns if >15 m). |
| **Geodetic Datum** | Text (Auto Default) | Required (Locked) | `geodeticDatum` | - | Always `WGS84`, the datum of device GPS. |
| **Collector(s)** | Text | Required | `recordedBy` | - | Name(s) or initials of field personnel collecting the specimen. |
| **Location (Country: Region, Site)** | Text | Required | - | `geo_loc_name` | Country, colon, region, then the site, e.g. `Canada: Ontario, Lake Opinicon`. Checked before saving. |
| **Organism Group** | Controlled Vocabulary | Required | - | `misc_param` | `Animalia (Vertebrate)`, `Animalia (Invertebrate)`, `Plantae (Vascular)`, `Plantae (Bryophyte/Algae)`, `Fungi/Lichen`. |
| **Taxon / Provisional ID** | Text | Required | - | `specific_host` | Field taxonomic identification (binomial or morphospecies). |
| **Individual / Host Tag ID** | Text | Optional | - | `host_subject_id` | Band number, PIT tag, ear tag, or permanent tree/plot tag ID. |
| **Broad Environment (Biome)** | Controlled Vocabulary | Required | - | `env_broad_scale` | `freshwater lake biome [ENVO:01000252]`, `freshwater river biome [ENVO:01000253]`, `freshwater biome [ENVO:00000873]`, `estuarine biome [ENVO:01000020]`, `marine biome [ENVO:00000447]`, `temperate broadleaf forest biome [ENVO:01000202]`, `temperate coniferous forest biome [ENVO:01000211]`, `temperate grassland biome [ENVO:01000193]`, `tundra biome [ENVO:01000180]`, `cropland biome [ENVO:01000245]`, `urban biome [ENVO:01000249]`, `terrestrial biome [ENVO:00000446]`. |
| **Local Environment** | Controlled Vocabulary | Required | - | `env_local_scale` | `lake [ENVO:00000020]`, `pond [ENVO:00000033]`, `reservoir [ENVO:00000025]`, `river [ENVO:00000022]`, `stream [ENVO:00000023]`, `spring [ENVO:00000027]`, `ditch [ENVO:00000037]`, `marsh [ENVO:00000035]`, `peatland [ENVO:00000044]`, `estuary [ENVO:00000045]`, `lagoon [ENVO:00000038]`, `intertidal zone [ENVO:00000316]`, `mudflat [ENVO:00000192]`, `sea coast [ENVO:00000303]`, `harbour [ENVO:00000463]`, `forest floor [ENVO:01001582]`, `agricultural field [ENVO:00000114]`. |
| **Tissue / Sample Material** | Controlled Vocabulary | Required | `preparations` | `env_medium` | `Leaf/Needle punch`, `Root/Rhizosphere`, `Bark/Cambium`, `Seed/Fruit`, `Mucosal/Skin swab`, `Fin/Toe/Ear clip`, `Blood`, `Feather/Hair`, `Fecal/Scat`, `Whole organism`. Exported as typed (not ontology terms). |
| **Storage Solution** | Controlled Vocabulary | Required | - | `samp_store_sol` | `None`, `95% Ethanol`, `Longmire's buffer`, `ATL buffer`, `RNAlater`, `Silica desiccant (dry)`. |
| **Storage Temperature** | Controlled Vocabulary | Required | - | `samp_store_temp` | `Room temp (no cooling)`, `4 °C (ice / fridge)`, `-20 °C (freezer)`, `-80 °C (deep freezer)`, `-196 °C (liquid N2)`. |
| **Storage Container** | Controlled Vocabulary | Optional | - | `samp_stor_device` | `Cryovial / tube`, `Sterivex housing`, `Zip-lock bag`, `Envelope`, `FTA card`, `Herbarium sheet (pressed)`. |
| **Sample Size / Quantity** | Text / Numeric | Optional | - | `samp_size` | Tissue mass (mg), blood volume (µL), number of leaf punches, or swabbing duration (s), typed with the unit. |
| **Life Stage / Phenology** | Controlled Vocabulary | Optional | - | `host_life_stage` | `Adult`, `Juvenile/Larva`, `Seedling/Sapling`, `Vegetative`, `Flowering`, `Fruiting`, `Senescent/Dormant`. |
| **Sex** | Controlled Vocabulary | Optional | - | `host_sex` / `plant_sex` | `Female`, `Male`, `Hermaphrodite`, `Monoecious`, `Dioecious`, `Indeterminate / N/A`. Monoecious and Dioecious go to plant_sex; the others to host_sex (Indeterminate as undeclared). |
| **Biometric Measurement** | Text / Numeric | Optional | - | `misc_param` | Snout-vent length (mm), fork length (mm), mass (g), or plant height / DBH (cm), typed with the unit. |
| **Health / Condition State** | Controlled Vocabulary | Optional | - | `host_disease_stat` | `Healthy/Asymptomatic`, `Lesions/Disease visible`, `Parasitized`, `Herbivory/Mechanical damage`, `Dead/Salvage`. |
| **Voucher ID / Catalog Link** | Text | Optional | - | `source_mat_id` | Herbarium sheet or museum voucher ID linked to the genetic tissue sample. |
| **Microhabitat / Substrate** | Text | Optional | - | `misc_param` | Specific microhabitat (e.g., epiphyte on *Acer*, benthic cobble, rotting log). |
| **Field Notes** | Text | Optional | - | `misc_param` | Anything else worth recording at the site. |
| **Specimen / Site Photo** | Media (Image) | Optional | - | `misc_param` | Diagnostic photo of the organism, diagnostic traits, or habitat. |
| **QA/QC: Fresh Gloves Worn?** | Boolean (Checkbox) | Required (QA/QC) | - | `misc_param` | Confirms gloves were changed between individuals to prevent cross-contamination. |
| **QA/QC: Tools Sterilized?** | Boolean (Checkbox) | Required (QA/QC) | - | `misc_param` | Confirms forceps, scalpels, biopsy punches, or secateurs were flame- or bleach-sterilized. |

### Projects made before v2.0

Projects keep the fields they were created with, and their samples export without losing a value:

- The single Preservation field is split on export into `samp_store_sol`, `samp_store_temp`, and `samp_stor_device` (table in [data-dictionary.md](data-dictionary.md)). A choice not in that table goes to `misc_param` as `Preservation;<value>`.
- The combined field "Turbidity (NTU) / Secchi (m)" goes to `misc_param` under its label, because a stored number may be NTU or meters.
- "Microhabitat / Substrate" goes to `misc_param`; "Tissue / Sample Material" goes to `env_medium`.
- Projects created before templates (v1) export every field to `misc_param` under its name.
