# Term verification: export columns

A check of every export column of eDNALite (see [data-dictionary.md](data-dictionary.md) and [eDNALite_Templates.md](eDNALite_Templates.md)) against the published standards, dated 2026-12-02.

Method: each MIxS column was looked up by slot name in mixs.yaml at tag v7.0.1 (1178 slots), and its term page was opened (all return HTTP 200 with the expected term). Each Darwin Core column was checked in the tdwg/dwc term list and its term page. ENVO pick-list values were checked in the EBI OLS4 API: label matches, term not obsolete, and every broad-scale value is a subclass of biome [ENVO:00000428].

Sources:
- MIXS = https://github.com/GenomicsStandardsConsortium/mixs/blob/v7.0.1/src/mixs/schema/mixs.yaml (release v7.0.1, 2026-08-01). Term pages: https://genomicsstandardsconsortium.github.io/mixs/<7-digit id>/
- DWC = https://github.com/tdwg/dwc/blob/master/vocabulary/term_versions.csv and https://dwc.tdwg.org/terms/
- ENVO = https://www.ebi.ac.uk/ols4/ontologies/envo
- FAIRe = https://github.com/FAIR-eDNA/FAIRe_checklist (Takahashi et al. 2025, Environmental DNA 7(3):e70100, doi 10.1002/edn3.70100). The project name is "FAIRe".

Verdict key: VERIFIED = the term exists and its definition fits the field. PARTIAL = the term exists, but its definition or value format fits only some values (reason given). Every column below exists in its standard; no column uses a term that is missing from MIxS v7.0.1.

### Columns every export has

| Column | Standard | Verdict | Note |
| :--- | :--- | :--- | :--- |
| samp_name | MIxS MIXS:0001107 | VERIFIED | Replaces dwc:eventID, which identifies an Event, not a sample. |
| project_name | MIxS MIXS:0000092 | PARTIAL | MIxS: "project within which the sequencing was organized"; the app project is the field campaign. |
| collection_date | MIxS MIXS:0000011 | VERIFIED | ISO 8601 with UTC offset, as in the MIxS example `2013-03-25T12:42:31+01:00`. |
| lat_lon | MIxS MIXS:0000009 | VERIFIED | "lat lon", decimal degrees, WGS84, at most 8 decimals. Replaces decimalLatitude / decimalLongitude (DwC and FAIRe names, not MIxS). |
| geodeticDatum | DwC dwc:geodeticDatum | VERIFIED | No MIxS slot names a datum. DwC best practice prefers `EPSG:4326`; `WGS84` is a listed example value. |
| preparations | DwC dwc:preparations | PARTIAL | DwC: "preparations and preservation methods for a MaterialEntity". The values (aquatic_eDNA, sed_eDNA, other_eDNA, tissue) are material categories, as Allen specified. |
| dynamicProperties | DwC dwc:dynamicProperties | VERIFIED | JSON key:value, as DwC recommends. |
| misc_param | MIxS MIXS:0000752 | PARTIAL | MIxS form is `{text};{float} {unit}`, multivalued. Text values (photo name, QA/QC `true`) are not floats; Allen accepts text. The term page does not say how several values share one cell: eDNALite joins entries with ` \| `. |
| edit_log | eDNALite | - | App audit trail, not a standard term. |

### Aquatic eDNA columns

| Field | Column | Standard | Verdict | Note |
| :--- | :--- | :--- | :--- | :--- |
| Sampler(s) | recordedBy | DwC dwc:recordedBy | VERIFIED | MIxS has no collector slot (the former `samp_collect_by` does not exist). |
| Location (Country: Region, Site) | geo_loc_name | MIxS MIXS:0000010 | VERIFIED | Pattern `{country}: {region}, {specific_location}`; the app checks the `Country: Region` part. Older projects may hold free text. |
| Sample Type | dynamicProperties | DwC | VERIFIED | Replaces basisOfRecord and samp_type (both misused for this field). |
| Broad Environment (Biome) | env_broad_scale | MIxS MIXS:0000012 | VERIFIED | 12 ENVO biomes, all verified. |
| Local Environment | env_local_scale | MIxS MIXS:0000013 | VERIFIED | 17 ENVO terms, all verified. Left out after the check: littoral zone (placed under environmental material in ENVO), wetland area, forested area, grassland area (placed under biome). |
| Environmental Medium | env_medium | MIxS MIXS:0000014 | VERIFIED | 6 ENVO materials. biofilm [ENVO:00002034] is a valid term but not a subclass of environmental material [ENVO:00010483]. ENVO:00002149 is now labelled "ocean water". |
| Collection Method | samp_collect_device | MIxS MIXS:0000002 | PARTIAL | Fits devices (pump, passive sampler, core). "Syringe filtration" and "Surface grab" are methods (samp_collect_method, MIXS:0001225, would fit them). |
| Volume Filtered (mL) | samp_vol_we_dna_ext | MIxS MIXS:0000111 | VERIFIED | `{float} milliliter`. |
| Filter Material & Pore Size | size_frac + misc_param | MIxS MIXS:0000017 | PARTIAL | size_frac holds the pore size (`0.22 micrometer`). MIxS describes the slot as "filtering pore size" but its example `0-0.22 micrometer` is a pass-through range; eDNA is kept on the filter. Filter material has no MIxS slot (`filter_type` is an air-filter list; `filter_material` is FAIRe only). |
| Storage Solution | samp_store_sol | MIxS MIXS:0001317 | VERIFIED | |
| Storage Temperature | samp_store_temp | MIxS MIXS:0000110 | PARTIAL | `{float} degree Celsius`; the choice Room temp is written as `ambient temperature`, which has no number. |
| Storage Container | samp_stor_device | MIxS MIXS:0001228 | VERIFIED | Text values are allowed. |
| Water Temperature (°C) | temp | MIxS MIXS:0000113 | VERIFIED | |
| pH | ph | MIxS MIXS:0001001 | VERIFIED | |
| Conductivity (µS/cm) | conduc | MIxS MIXS:0000692 | VERIFIED | Written in microSiemens per centimeter; the MIxS preferred unit is milliSiemens per centimeter. |
| Turbidity (NTU) | turbidity | MIxS MIXS:0000191 | VERIFIED | |
| Secchi Depth (m) | misc_param | MIxS MIXS:0000752 | - | No MIxS slot for Secchi depth or water clarity. |
| Sampling Depth (m) | depth | MIxS MIXS:0000018 | VERIFIED | |
| Visual Species Observed | misc_param | MIxS MIXS:0000752 | - | No slot for field sightings. |
| Field Notes | misc_param | MIxS MIXS:0000752 | - | |
| QA/QC checkboxes | misc_param | MIxS MIXS:0000752 | - | No field-hygiene slot. |

### Organismal / Tissue columns

| Field | Column | Standard | Verdict | Note |
| :--- | :--- | :--- | :--- | :--- |
| Collector(s) | recordedBy | DwC dwc:recordedBy | VERIFIED | |
| Location (Country: Region, Site) | geo_loc_name | MIxS MIXS:0000010 | VERIFIED | As Aquatic. |
| Organism Group | misc_param | MIxS MIXS:0000752 | - | env_broad_scale is a biome, not a taxon group; no MIxS slot fits. |
| Taxon / Provisional ID | specific_host | MIxS MIXS:0000029 | PARTIAL | Title "host scientific name"; replaces the non-existent `host_sci_name`. The sampled organism is the target, not a host of a microbiome. |
| Individual / Host Tag ID | host_subject_id | MIxS MIXS:0000861 | VERIFIED | |
| Broad / Local Environment | env_broad_scale, env_local_scale | MIxS | VERIFIED | Same lists as Aquatic. |
| Tissue / Sample Material | env_medium | MIxS MIXS:0000014 | PARTIAL | Allen's rule. Values are the app's choices, not ontology terms (MIxS asks for `label [id]`). Replaces the non-existent `samp_mat_type`. |
| Storage Solution / Temperature / Container | samp_store_sol, samp_store_temp, samp_stor_device | MIxS | as Aquatic | |
| Sample Size / Quantity | samp_size | MIxS MIXS:0000001 | PARTIAL | MIxS: volume, mass, or area. Counts (punches) and swab times do not fit. |
| Life Stage / Phenology | host_life_stage | MIxS MIXS:0000251 | VERIFIED | |
| Sex | host_sex or plant_sex | MIxS MIXS:0000811, MIXS:0001059 | VERIFIED | host_sex enum: female, male, hermaphrodite, undeclared. Monoecious and Dioecious exist only in the plant_sex enum. |
| Biometric Measurement | misc_param | MIxS MIXS:0000752 | - | host_length, host_tot_mass, host_height exist, but one free-text field cannot say which was measured. |
| Health / Condition State | host_disease_stat | MIxS MIXS:0000031 | PARTIAL | "diseases with which the host has been diagnosed"; Healthy, Herbivory, and Dead/Salvage are not diagnoses. |
| Voucher ID / Catalog Link | source_mat_id | MIxS MIXS:0000026 | VERIFIED | Definition names the INSDC /specimen_voucher qualifier. |
| Microhabitat / Substrate | misc_param | MIxS MIXS:0000752 | - | Free text; env_local_scale needs an ontology term. |
| QA/QC checkboxes | misc_param | MIxS MIXS:0000752 | - | |

### Versions

- MIxS v7.0.1 (2026-08-01). The v7.0.0 to v7.0.1 change list (https://genomicsstandardsconsortium.github.io/mixs/version-changes/v7.0.0_to_v7.0.1-counts/) adds and removes no slots; none of the 17 slots with a changed pattern is used here.
- Darwin Core: term list on tdwg/dwc master, accessed 2026-12-02. All 4 DwC column names exist with status "recommended".
- FAIRe checklist v1.0.2 / v1.0.3 (same terms). eDNALite does not export FAIRe-only names.
