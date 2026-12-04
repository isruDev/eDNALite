# eDNALite

[![DOI](https://img.shields.io/badge/DOI-10.5281%2Fzenodo.19477477-1073c8?logo=doi&logoColor=white)](https://doi.org/10.5281/zenodo.19477477) [![License: MIT](https://img.shields.io/badge/license-MIT-yellow.svg)](./LICENSE)

eDNALite is a phone app for logging environmental DNA (eDNA) sample metadata in the field. Create a project from a metadata template, scan the code on each sample container, let the app record the time and the GPS position, and export the data as CSV or SQLite.

eDNALite is a Progressive Web App: a website that you add to the home screen like an app. After the first load it works without a connection. All data stays on the device.

Live app: https://isrudev.github.io/eDNALite/

| If you want to | Read |
| :--- | :--- |
| Use the app in the field | [Install](#install), then the [Tutorial](#tutorial-make-your-field-data-fair) |
| See what the app records and exports | [Template field list](docs/eDNALite_Templates.md) and [example exports](examples/) |
| Change the code | [Development](#development) and [CONTRIBUTING.md](./CONTRIBUTING.md) |

## Why eDNALite

Field eDNA collection often relies on paper datasheets, phone photos of labels, and typing the data in again at the bench. Each step adds errors. eDNALite records every sample against a fixed list of fields, on the phone, at the sampling site.

Each template field is tagged with a term from two data standards: Darwin Core (for biodiversity records) and MIxS (for samples that are sequenced). The tags let you match the export columns to the columns that databases such as GBIF and NCBI expect.

## Install

There is nothing to download from an app store. Open the [live app](https://isrudev.github.io/eDNALite/) in the phone's browser while online, then add it to the home screen:

| | iPhone or iPad | Android |
| :--- | :--- | :--- |
| Browser | Safari | Chrome |
| Steps | Tap the Share button, then **Add to Home Screen**, then **Add**. | Tap the three-dot menu, then **Add to Home screen** or **Install app**, then confirm. |

The app shows the same steps under **More → Offline Access (iOS)** and **More → Offline Access (Android)**.

Before the first field day:

1. Open the installed app once while online.
2. Open **More → Offline Access** for your phone. Wait until it shows **Ready for offline use**. The app files are then stored on the phone.
3. Allow location when the browser asks. It asks when the app starts.
4. Create your projects in the installed app, not in a browser tab. A phone can store the data of the installed app and the data of the browser tab separately.

### Permissions and files

These points apply to iPhone and Android.

- **Camera.** The browser asks for the camera when you tap **Scan Sample**. If you deny it, or the camera is not available, the scan screen shows a message. **Enter ID Manually** always works.
- **Location.** GPS needs location permission for the browser. If the header shows **No GPS**, allow location in the phone settings, then tap **Retake GPS** on the sample form. If the header shows **check Precise Location**, the phone is giving the app an approximate position: turn on precise location for the browser in the phone settings.
- **Files.** Exports, template files, and site photos leave the app as files. For a site photo the app asks every time: download or share sheet. The app opens the phone's share sheet (the Share menu) when the browser can share that type of file. If the browser cannot, the file goes to the browser's downloads folder. The result depends on the phone, the browser, and the file type.
- **Storage.** Projects and samples are stored in the browser's storage on the phone. If you clear the browser's site data or remove the installed app, the phone can delete them. Export before you do either.
- **Settings.** **More → Settings** has the theme (Auto, Light, Dark) and the text size of the sample form.

## Tutorial: make your field data FAIR

FAIR means Findable, Accessible, Interoperable, and Reusable. Data is easier to reuse when every sample has the same fields, and each field maps to a published standard. The built-in templates give every field a Darwin Core (DwC) term and a MIxS term. This tutorial shows how to set up a project so that every sampler records the same fields in the same way.

### Step 1: Fields the app records for you

You do not create fields for the sample ID, the time, the position, or the photo. The app records them for every sample:

- **Sample ID.** Tap **Scan Sample** and scan the QR code or barcode on the sample container (Code 128, Code 39, EAN-13, EAN-8, UPC-A, and UPC-E barcodes are read). Or tap **Enter ID Manually** and type the ID. If the ID is already in the project, the app asks whether to update that sample.
- **Date and time.** The phone's clock, in local time, to the minute. You can change it, and **Retake Time** sets it to the current time. The app stores the UTC offset of the phone's time zone with it, and the export writes ISO 8601 local time with that offset, for example `2026-06-12T09:14:00-04:00`.
- **Latitude and longitude.** Decimal degrees from the phone's GPS (WGS84), with the horizontal accuracy in meters. A GPS fix is one position reading. A fix with an accuracy of 15 m or better is shown as locked. A less accurate fix is shown with the warning `low accuracy, wait or retake`. **Retake GPS** discards the fix and starts again. You can save a sample without a fix; its coordinates are then empty. When you scan the ID of a sample that already exists and update it, the form keeps the coordinates saved the first time; tap **Retake GPS** to replace them with the current position.
- **Site photo.** Optional. After the sample ID, the app asks **Take a site photo?** Tap **Take Photo**, or **Not Now** to skip. When you save the sample, the app stores the sample first, then asks where the photo goes: **Save to phone** puts it in the downloads folder, **Send / share** opens the share sheet. The file is named `<project>_<sample ID>.jpg`. After a download the app asks **Did the photo save?**: tap **Yes, it saved** only when the photo is in the Downloads folder, otherwise **Try again**. If the share sheet is closed or the save fails, the app says **Photo not saved yet** and asks again; **Not now** keeps the sample without the photo and says so. The app stores only the filename with the sample, so keep the photo files together with your export.

### Step 2: Choose a template

When you create a project, pick a template:

- **Aquatic eDNA**: water and sediment eDNA (FAIRe / MIxS / Darwin Core).
- **Organismal / Tissue**: animal and plant tissue or voucher samples.
- **Custom**: start with no fields and add your own.

Each template field is a button. Tap a field to turn it off for this project. Some template fields are pick lists (a fixed set of choices), so every sampler records the same spelling. The full field list, with the Darwin Core term and the MIxS term of each field, is in [docs/eDNALite_Templates.md](docs/eDNALite_Templates.md).

Add your own fields under **Custom Fields**. A custom field is free text or a checkbox, and it is always optional. If you rename a custom field, the values already recorded under it are kept. A field name cannot contain `;` or `|`. Type the unit with the value, for example `2.5 m`.

To give every sampler the same fields:

1. Tap **Share Template** on the project dashboard. The app makes a `.json` template file.
2. Send the file to each sampler.
3. Each sampler taps **More → Import Template** and picks the file. The app creates the same project, so all exports have the same columns.

**Copy Summary** on the project dashboard copies one paragraph of plain text that lists every field with its unit, choices, and standard terms. Paste it into a methods section.

### Step 3: Required fields and QA/QC checks

A red asterisk marks a field that you must complete before the app saves the sample. There are two kinds:

- Required fields must have a value.
- QA/QC (quality assurance and quality control) checkboxes must be checked. Examples are **QA/QC: Sterile Gloves Worn?** and **QA/QC: Gear Decontaminated?** in the Aquatic eDNA template. They confirm the steps that prevent contamination.

Custom checkboxes are optional and do not block saving.

The app records every change to a saved sample: the time of the change, the old value, and the new value. The sample screen shows the changes under **Edit history**, and the export has them in the `edit_log` column.

### Step 4: Export and back up

Tap **Export Data** on the project dashboard, then **Export CSV** or **Export SQLite**. The file is named `<project>_<date>_<time>.csv` or `<project>_<date>_<time>.db` (for example `Lake_2026-06-15_103000.csv`), so every export has a new name. It opens in the share sheet or goes to the downloads folder (see [Permissions and files](#permissions-and-files)). After a download the app asks **Did the CSV file save?** (or SQLite): tap **Yes, it saved** only when the file is in the Downloads folder, otherwise **Try again**. If the share sheet is closed, the app says the file is not saved yet and offers **Try again**. Example exports for both templates are in [examples/](examples/).

Both formats have one row per sample and the same columns. Column names are MIxS v7.0.1 terms, plus the Darwin Core terms `geodeticDatum`, `recordedBy`, `preparations`, and `dynamicProperties`. [docs/data-dictionary.md](docs/data-dictionary.md) explains every column in plain words, with its standard, term link, and format. Every export starts with these columns:

| Column | Content |
| :--- | :--- |
| `samp_name` | Sample ID |
| `project_name` | Project title |
| `collection_date` | Date and time with UTC offset, e.g. `2026-06-12T09:14:00-04:00` |
| `lat_lon` | Latitude and longitude, decimal degrees, separated by a space (empty without a GPS fix) |
| `geodeticDatum` | `WGS84` (empty without a GPS fix) |

Template fields follow, each in the column of its term (see [docs/eDNALite_Templates.md](docs/eDNALite_Templates.md)). The last two columns of every export:

| Column | Content |
| :--- | :--- |
| `misc_param` | Every value with no MIxS term, as `name;value unit`, entries joined by ` \| `. For example `GPS accuracy;4.8 m \| Secchi depth;1.2 m \| Water Colour;brown`. Custom fields, QA/QC checks, GPS accuracy, and the photo filename go here. |
| `edit_log` | Every change as `time field: old -> new`, joined by `; ` (time in UTC) |

More about the export:

- The SQLite file has one table, `samples`. All columns are text.
- If a field was removed from the project, the values recorded under it are still exported.
- `|` is reserved by the app: a `|` (or full-width `｜`) entered in any field, by any route, becomes `/`, and the app says so under the field. The only `|` in an export are the ` | ` separators between `misc_param` entries, so the entries always split cleanly. Inside a `misc_param` name, `;` is also written as `,`.

eDNALite stores data only on the device and does not send it to a server. Export after each sampling day and copy the CSV or SQLite file, and the photo files, to a second place.

### Back up and move your data

Use a backup to keep a copy of everything, or to move your projects to a new phone or a new app address.

Why backups matter: eDNALite keeps your samples in the browser's storage on the phone, and a browser may delete that storage without asking. Chrome does this when the phone is almost full, unless it agreed to keep the app's data, and it often does not agree for an app opened from a home-screen shortcut. A backup file saved off the phone is the only copy that survives. The app shows one line with a **Back up now** button when the browser did not agree to keep the data, when the phone is almost out of space (less than 200 MB the app can use), and when 10 new samples or 7 days have passed without a backup. **Not now** hides the line until the reason gets worse.

1. On the phone that has the data, tap **More**, then **Back up all data**, then **Save backup file**. One file, for example `eDNALite-backup-2026-12-03-141502.json` (date and time), holds every project and every sample. Send it somewhere off the phone, for example to your email. When the phone downloads the file instead of opening the share screen, the app asks **Did the backup file save?**: tap **Yes, it saved** only when the file is in the Downloads folder, otherwise **Try again**. Until then the backup reminder stays.
2. Photos are not in the backup file. The app saves each photo on the phone as a separate picture; copy those pictures yourself. The backup screen says how many samples have a photo.
3. On the other phone (or the new address), open eDNALite, tap **More**, then **Restore backup**, and pick the file.
4. The app checks the whole file first and shows what it will do, for example "12 projects, 340 samples: 3 new, 0 replaced, 337 already here". Tap **Restore**, or **Cancel** to change nothing.

What a restore does:

- It only adds. It never deletes anything on the phone.
- A project or sample that is already on the phone is replaced only when the backup copy is newer.
- Restoring the same file twice adds nothing the second time.
- A damaged file, or a file that is not an eDNALite backup, changes nothing. The app says what is wrong.
- iPhone and iPad: restore inside the installed app (Home Screen icon), not in Safari. They do not share storage, so data restored in Safari does not show in the app.

For other programs: the file is JSON with `"format": "ednalite-backup"` and `"version": 1`, then `projects` and `samples`, each record exactly as the app stores it.

## Walkthrough

The images come from the app itself. `npm run screenshots` makes them (see [Development](#development)).

| | |
| :---: | :---: |
| ![Choosing a template](docs/walkthrough/light-01-new-project-template.png) | ![Adding a custom field](docs/walkthrough/light-02-custom-field.png) |
| 1. Choose a template | 2. Turn fields off, add custom fields |
| ![Project dashboard](docs/walkthrough/light-03-project-dashboard.png) | ![Photo prompt](docs/walkthrough/light-04-photo-prompt.png) |
| 3. Project dashboard | 4. Site photo, or Not Now |
| ![Sample entry with GPS](docs/walkthrough/light-05-sample-entry-gps.png) | ![QA/QC checkboxes](docs/walkthrough/light-06-qaqc-checkboxes.png) |
| 5. Sample form with a GPS fix | 6. Required QA/QC checkboxes |
| ![Edit history](docs/walkthrough/light-07-edit-history.png) | ![Export](docs/walkthrough/light-08-export.png) |
| 7. Edit history after a change | 8. Export to CSV or SQLite |

## Development

eDNALite is static files: JavaScript modules, HTML, and CSS, with no build step and no framework. Any static file server can serve it. Everything the app needs at runtime, including the third-party libraries in `lib/`, is in this repository.

Requirements: Node.js 18 or newer (for the tests only) and Python 3 (or any other static file server).

### Run locally

```bash
git clone https://github.com/isruDev/eDNALite.git
cd eDNALite

# Serve the folder. On macOS and Linux the command can be python3.
python -m http.server 8080
```

Open `http://localhost:8080` in a current browser. The service worker, the camera, and GPS need a secure origin: `localhost` or HTTPS.

The service worker is the script that stores the app files for offline use. It serves the stored copy of every file, so an edit does not show on a normal reload. While you develop, select **Update on reload** in Chrome DevTools (Application → Service workers), or use a private window.

### Test

```bash
# Install the test tools (Vitest, Playwright)
npm install
npx playwright install chromium

# Unit and integration tests
npm test

# End-to-end tests. Starts a server on port 8080, or uses the server that already runs there.
npx playwright test

# End-to-end tests on a different port (bash)
E2E_PORT=9000 npx playwright test
```

In PowerShell, set the port with `$env:E2E_PORT = 9000` before `npx playwright test`.

### Other scripts

```bash
# Unit tests in watch mode, and with a coverage report in coverage/
npm run test:watch
npm run test:coverage

# Make the README walkthrough screenshots again, into docs/walkthrough/
npm run screenshots

# The same in dark mode. Writes dark-*.png next to the light images.
SCHEME=dark npm run screenshots

# Rebuild the example exports in examples/ after a change to the export code
npm run examples

# Manuscript figures: the walkthrough steps on the live app, at 3x resolution, into docs/figures/
npm run figures
```

`npm run screenshots` always uses port 8080. It starts a server there, or uses the server that already runs there, so stop any other server on that port first. `npm run figures` needs the live app to be the same version as this code. To make the figures from a local copy, run `BASE_URL=http://localhost:8080/ npm run figures`.

### Release

GitHub Pages serves the site from the root of the `main` branch. A push to `main` is the deploy.

The service worker serves its stored files until its cache name changes. For every release:

1. Run `npm run hotfix`. It runs the unit and integration tests. If they pass, it increases `CACHE_NAME` in `sw.js` by one.
2. Commit `sw.js` together with the change.
3. Push to `main`.

An open or installed app looks for a new version when it starts and each time it comes back on screen, while it is online. When the new version is downloaded, the app does one of two things:

- **No form has unsaved input:** the app reloads by itself and shows the new version. The user sees one short reload.
- **A form has typed input that is not saved:** an **Update ready** banner shows at the bottom of the screen, with one large **Reload now** button. The typed input stays. The app reloads by itself when the form is saved or left. A tap on **Reload now** reloads at once and clears the unsaved input.

What to tell attendees after a release: "Open the app while you have signal. If you see **Update ready**, save your sample, then tap **Reload now**." If an app still shows the old version, fully close it and open it again while online.

### Tech stack

- JavaScript ES modules, with no bundler and no transpiler
- IndexedDB (the browser's built-in database) through [`idb`](https://github.com/jakearchibald/idb) for storage on the device
- [`html5-qrcode`](https://github.com/mebjas/html5-qrcode) for QR code and barcode scanning
- [`sql.js`](https://github.com/sql-js/sql.js) (SQLite compiled to WebAssembly) for the SQLite export
- [`papaparse`](https://www.papaparse.com/) for the CSV export
- A service worker that stores every app file on first load and serves the stored copy first
- Vitest and Playwright for tests

### Repository layout

```
index.html           Page shell and one container per screen
js/app.js            Hash-based router, service worker registration
js/sw-update.js      Finds a new app version and reloads into it
js/update-banner.js  "Update ready" banner with the Reload now button
js/unsaved-input.js  Tells the update whether a form has unsaved input
js/db.js             IndexedDB storage (projects and samples)
js/field-model.js    Field definitions, built-in fields, required-field checks
js/templates.js      Aquatic eDNA and Organismal / Tissue templates
js/template-share.js Template file (share and import) and the methods summary
js/backup.js         Backup file of all data, and its check before a restore
js/backup-status.js  When to warn that samples are not backed up (#41 rules)
js/storage-health.js Browser storage answers: data kept or not, free space
js/edit-log.js       Edit history (change detection and export format)
js/export.js         CSV and SQLite export
js/gps.js            Continuous high-accuracy GPS watch (15 m lock threshold)
js/gps-pill.js       GPS status indicator in the header
js/scanner.js        QR code and barcode scanning
js/photo.js          Site photo capture and save
js/file-share.js     Share sheet with a download fallback (exports, photos, templates)
js/ui.js             Shared UI helpers (views, toasts, dialogs)
js/util.js           Text formatting (filenames, coordinates, times)
js/views/            One module per screen (home, project form, dashboard, ...)
css/style.css        All styles, light and dark theme
sw.js                Service worker (versioned cache of the app files)
manifest.json        Web app manifest (name, icons, colors)
icons/               App icons
lib/                 Third-party libraries, copied into the repository
docs/                Template field list, term verification, walkthrough images
examples/            Example CSV, SQLite, and template files for each template
scripts/             Release (hotfix), screenshot, and example-export scripts
tests/               Vitest unit and integration tests
e2e/                 Playwright end-to-end tests
```

## Citation

If you use eDNALite in published research, cite the archived release. The DOI below always resolves to the latest version on Zenodo. To cite one exact release, use the DOI of that version from the Zenodo page.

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

On GitHub, the **Cite this repository** button in the repository sidebar gives the same citation. It reads [`CITATION.cff`](./CITATION.cff).

## Contributing

Pull requests are welcome. Read [CONTRIBUTING.md](./CONTRIBUTING.md) first. For a change larger than a small fix, open an issue before you start, so the scope is agreed.

## Support

Report bugs, request features, and ask questions in the [GitHub issue tracker](https://github.com/isruDev/eDNALite/issues).

## License

eDNALite is released under the MIT License; see [LICENSE](./LICENSE) for the full text.

The libraries in `lib/` keep their own licenses: html5-qrcode (Apache-2.0), idb (ISC), Papa Parse (MIT), and sql.js (MIT). Versions, sources, checksums, and license texts are listed in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).
