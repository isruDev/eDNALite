# Example exports

Exports from two example projects, one for each built-in template. The app's own export code made them.

| Template | CSV | SQLite | Template file |
| --- | --- | --- | --- |
| Aquatic eDNA | [aquatic.csv](aquatic.csv) | [aquatic.db](aquatic.db) | [aquatic_template.json](aquatic_template.json) |
| Organismal / Tissue | [organismal.csv](organismal.csv) | [organismal.db](organismal.db) | [organismal_template.json](organismal_template.json) |

Each project has 3 samples. The aquatic example includes a field negative control (a blank). One sample in each project was changed after collection, so its `edit_log` column has an entry. The sample values are illustrative. They are not real survey data.

## File layout

The [main README](../README.md#step-4-export-and-back-up) describes the columns of the CSV and SQLite files, and [docs/data-dictionary.md](../docs/data-dictionary.md) explains each one. Each SQLite file has one table, `samples`.

To load a template file in the app, tap **More → Import Template**. A template file is JSON with these properties:

| Property | Value |
| --- | --- |
| `format` | `ednalite-template` |
| `version` | `1` |
| `title` | The project title |
| `templateId` | `aquatic`, `organismal`, `custom`, or `null` |
| `fields` | The list of fields |

Each field has these properties:

| Property | Value |
| --- | --- |
| `key` | The name the app stores the value under. It does not change when the label changes. |
| `label` | The name shown in the app, and the `misc_param` name of a field with no standard term |
| `type` | `text`, `number`, `choice`, or `checkbox` |
| `status` | `required`, `qaqc`, or `optional` |
| `options` | The choices of a `choice` field |
| `unit`, `dwc`, `mixs`, `description` | Optional: the unit, the Darwin Core term, the MIxS v7.0.1 term, and help text |
| `format` | Optional: `geo_loc_name` makes the app check the `Country: Region, Site` form |

## Rebuild

After a change to the export code, run `npm run examples`. `npm test` fails until the files match the export code.
