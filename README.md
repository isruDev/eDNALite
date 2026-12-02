# eDNALite

[![DOI](https://img.shields.io/badge/DOI-10.5281%2Fzenodo.19477477-1073c8?logo=doi&logoColor=white)](https://doi.org/10.5281/zenodo.19477477) [![License: MIT](https://img.shields.io/badge/license-MIT-yellow.svg)](./LICENSE)

Offline-first Progressive Web App for field technicians to log environmental DNA (eDNA) sample metadata. Set up projects from a metadata template, scan sample QR codes in the field, auto-capture GPS coordinates, and export the data as CSV or SQLite.

Live app: https://isrudev.github.io/eDNABook/

## Why eDNALite

Field eDNA collection traditionally relies on paper datasheets, phone photos of labels, and manual transcription once you are back at the bench. Errors compound at every step. eDNALite runs entirely in your browser, works offline, and records every sample against a fixed list of fields. Each template field is tagged with a Darwin Core and a MIxS term, so the export can be matched to the columns that GBIF, NCBI, and other databases expect.

## Tutorial: Making Your Field Data FAIR with eDNALite

FAIR (Findable, Accessible, Interoperable, and Reusable) data needs metadata that maps to established standards. The built-in templates give every field a **Darwin Core (DwC)** term and a **MIxS** term. This guide shows how to set up a project so that every sampler records the same fields the same way.

### Step 1: The Auto-Generated Fields

You do not need to create fields for temporal or spatial data. To reduce transcription errors, eDNALite records these for every sample automatically:

- **Sample ID** — Captured when you scan the QR code or barcode on the sample container (or typed with **Enter ID Manually**, which is also the fallback when the camera is denied or unavailable).
- **Collection date and time** — The device clock in local time, to the minute, exported as `YYYY-MM-DDTHH:MM` (ISO 8601, no time zone offset). **Retake Time** resets it to now.
- **Latitude and longitude** — WGS84 decimal degrees from the device GPS, with the horizontal accuracy in meters. The fix shows as locked at 15 m or better and as a warning above that; **Retake GPS** discards the fix and starts over. A sample can be saved without a fix; its coordinates are then empty.
- **Site photo** — Optional. **Not Now** skips it. The image is saved to the device through the share sheet or a download; the app stores only its filename with the sample.

### Step 2: Choosing a Template

When you create a project, pick a starting template:

- **Aquatic eDNA** — water and sediment eDNA (FAIReDNA / MIxS / Darwin Core).
- **Organismal / Tissue** — animal and plant tissue or voucher samples.
- **Custom** — start empty.

Each template field is a button: tap it to turn it off for this project. Add your own fields under **Custom Fields**; a custom field is free text or a checkbox, and is optional. The full field list, with the Darwin Core and MIxS term each field maps to, is in [docs/eDNALite_Templates.md](docs/eDNALite_Templates.md).

Controlled-vocabulary fields are pick lists, so every sampler records the same spelling. Renaming a custom field never loses the values already recorded under it.

To give every collector the same fields, tap **Share Template** on the project dashboard and send the `.json` file. Collectors open **More → Import Template** to create the same project, so their exports have matching columns. **Copy Summary** copies a plain-text paragraph that lists every field with its unit and standard terms, ready for a methods section.

### Step 3: Enforcing Sample Integrity (QA/QC)

Contamination tracking is critical for robust eDNA methodology. Template fields marked with a red asterisk are required, and the QA/QC checkboxes (for example **Sterile Gloves Worn?** and **Gear Decontaminated?**) must be checked before a sample can be saved. Custom checkboxes can be added for your own protocols; they are optional and do not block saving.

Editing a saved sample never overwrites the original silently: every change is recorded with its time, old value, and new value, shown as **Edit history** on the sample and exported in an `edit_log` column.

### Step 4: Export and Backup

When you return from the field, tap **Export Data** on a project dashboard and choose CSV or SQLite. The file opens in the share sheet, or downloads where sharing files is not supported. Example exports for both templates are in [examples/](examples/).

Both formats have one row per sample and the same columns, in this order:

| CSV header | SQLite column | Content |
| :--- | :--- | :--- |
| `Project Name` | `project_name` | Project title |
| `eventID` | `eventID` | Sample ID |
| `eventDate` | `eventDate` | Collection date and time, `YYYY-MM-DDTHH:MM` local time |
| `decimalLatitude` | `decimalLatitude` | Latitude, decimal degrees (empty without a GPS fix) |
| `decimalLongitude` | `decimalLongitude` | Longitude, decimal degrees (empty without a GPS fix) |
| `GPS Accuracy` | `gps_accuracy` | Horizontal accuracy in meters |
| `Photo` | `photo` | Site photo filename |
| one per project field | one per project field | CSV uses the field label; SQLite uses the label in lowercase with every run of other characters replaced by `_` (for example `volume_filtered_ml`). Checkboxes are `true` or `false`. |
| `edit_log` | `edit_log` | Every correction as `time field: old -> new`, joined by `; ` (time in UTC) |

The SQLite file has one table, `samples`. A value recorded under a field that was later removed from the project is still exported, in an extra column named with the field's internal key. Template fields are exported under their labels, not their standard terms: to submit to a database, rename those columns with the Darwin Core or MIxS term listed for each field in [docs/eDNALite_Templates.md](docs/eDNALite_Templates.md).

eDNALite stores data only on the device. Nothing is sent to a server, so export and back up your CSV or SQLite files after each sampling day.

## Walkthrough

Generated from the current app with `npm run screenshots` (see [Development](#development)).

| | |
| :---: | :---: |
| ![Choosing a template](docs/walkthrough/light-01-new-project-template.png) | ![Adding a custom field](docs/walkthrough/light-02-custom-field.png) |
| 1. Choose a template | 2. Turn fields off, add custom fields |
| ![Project dashboard](docs/walkthrough/light-03-project-dashboard.png) | ![Photo prompt](docs/walkthrough/light-04-photo-prompt.png) |
| 3. Project dashboard | 4. Site photo, or Not Now |
| ![Sample entry with GPS](docs/walkthrough/light-05-sample-entry-gps.png) | ![QA/QC checkboxes](docs/walkthrough/light-06-qaqc-checkboxes.png) |
| 5. Sample entry with GPS fix | 6. Required QA/QC checkboxes |
| ![Edit history](docs/walkthrough/light-07-edit-history.png) | ![Export](docs/walkthrough/light-08-export.png) |
| 7. Edit history after a correction | 8. Export to CSV or SQLite |

## Installation

eDNALite is a Progressive Web App — there is nothing to install from an app store. Visit the [live app](https://isrudev.github.io/eDNABook/), then use your browser's **Add to Home Screen** option:

- **iOS (Safari):** Tap the Share icon, then *Add to Home Screen*.
- **Android (Chrome):** Tap the menu, then *Install app* or *Add to Home Screen*.

After the first load the app works offline, in the browser or from the home screen. In-app, **More → Offline Access (iOS)** and **More → Offline Access (Android)** give install steps for each platform.

## Development

eDNALite is built as static files with **no build step** — vanilla JavaScript, HTML, and CSS served directly by any HTTPS-capable static host. Everything the app needs at runtime (including third-party libraries in `lib/`) is in this repository.

Requirements: Node.js 18 or newer (tests only) and Python 3 (or any static file server).

### Run locally

```bash
git clone https://github.com/isruDev/eDNABook.git
cd eDNABook

# Serve the folder (any static file server works; on macOS and Linux the command may be python3)
python -m http.server 8080
```

Open `http://localhost:8080` in a modern browser. The service worker, camera, and GPS need a secure origin: `localhost` or HTTPS.

The service worker caches every app file on first load, so an edit does not show up on a plain reload. While developing, tick **Update on reload** (Chrome DevTools → Application → Service workers) or use a private window.

### Test

```bash
# Install test tooling (Vitest, Playwright)
npm install
npx playwright install chromium

# Unit and integration tests
npm test

# End-to-end tests. Starts a server on port 8080, or uses the one already running there.
npx playwright test

# Same, on another port
E2E_PORT=9000 npx playwright test
```

### Other scripts

```bash
# Regenerate the README walkthrough screenshots into docs/walkthrough/ (uses port 8080)
npm run screenshots

# Same in dark mode; writes dark-*.png next to the light ones
SCHEME=dark npm run screenshots

# Rebuild the example exports in examples/ after an export change
npm run examples

# Manuscript figures from the deployed app, 3x resolution, into docs/figures/
npm run figures
```

### Releasing

The site is served by GitHub Pages from the root of the `main` branch, so a push to `main` is the deploy.

The service worker serves cached files until its cache name changes. `npm run hotfix` runs the full test suite and, only if it passes, bumps `CACHE_NAME` in `sw.js`. Commit `sw.js` together with the change. An installed app downloads the new version the next time it is opened online and shows it on the reload after that; on iOS, fully close and reopen the app.

### Tech stack

- Vanilla JavaScript ES modules (no bundler, no transpiler)
- IndexedDB via [`idb`](https://github.com/jakearchibald/idb) for local storage
- [`html5-qrcode`](https://github.com/mebjas/html5-qrcode) for in-browser QR scanning
- [`sql.js`](https://github.com/sql-js/sql.js) (SQLite compiled to WebAssembly) for SQLite export
- [`papaparse`](https://www.papaparse.com/) for CSV generation
- Service Worker with a cache-first precache strategy for offline support
- Vitest + Playwright for testing

### Repository layout

```
index.html          SPA shell and view containers
js/app.js           Hash-based router, service worker registration
js/db.js            IndexedDB CRUD (projects + samples)
js/field-model.js   Field definitions, built-in fields, required-field checks
js/templates.js     Aquatic eDNA and Organismal / Tissue templates
js/template-share.js Template file (share / import) and the methods summary
js/edit-log.js      Non-destructive edit history (diff + export formatting)
js/export.js        CSV and SQLite export
js/gps.js           Continuous high-accuracy GPS watch (15 m lock threshold)
js/gps-pill.js      GPS status indicator in the header
js/scanner.js       QR and barcode scanning
js/photo.js         Site photo capture and save
js/file-share.js    Share sheet with a download fallback (exports, photos, templates)
js/ui.js            Shared UI helpers (views, toasts, dialogs)
js/util.js          Small formatting helpers (filenames, coordinates)
js/views/           View render functions (home, project form, dashboard, ...)
css/style.css       All styles, dark-mode tokens, animations
sw.js               Service worker (versioned precache)
manifest.json       PWA manifest
icons/              App icons
lib/                Vendored third-party libraries
docs/               Template field list, term verification, walkthrough images
examples/           Example CSV, SQLite, and template files for each template
scripts/            Release (hotfix), screenshot, and example-export scripts
tests/              Vitest unit and integration tests
e2e/                Playwright end-to-end specs
```

## Citation

If you use eDNALite in published research, please cite the archived release. The concept DOI below always resolves to the latest version on Zenodo; use a version-specific DOI if you need to cite an exact release for reproducibility.

> Tian, H., & Schmidt, L. (2026). *eDNALite*. Zenodo. https://doi.org/10.5281/zenodo.19477477

BibTeX:

```bibtex
@software{tian_schmidt_2026_ednalite,
  author    = {Tian, Haolun and Schmidt, Luke},
  title     = {eDNALite},
  year      = 2026,
  month     = apr,
  publisher = {Zenodo},
  doi       = {10.5281/zenodo.19477477},
  url       = {https://doi.org/10.5281/zenodo.19477477}
}
```

GitHub also supports citation export via the **Cite this repository** button on the repo sidebar, which reads from [`CITATION.cff`](./CITATION.cff).

## Support

Bug reports, feature requests, and questions go in the [GitHub issue tracker](https://github.com/isruDev/eDNABook/issues).

## License

eDNALite is released under the MIT License; see [LICENSE](./LICENSE) for the full text.

The libraries in `lib/` keep their own licenses: html5-qrcode (Apache-2.0), idb (ISC), Papa Parse (MIT), and sql.js (MIT). Versions, sources, checksums, and license texts are listed in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).

## Contributing

Pull requests are welcome. Read [CONTRIBUTING.md](./CONTRIBUTING.md) first, and open an issue before starting non-trivial work so we can align on scope.
