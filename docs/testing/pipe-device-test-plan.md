# Device test plan: reserved "|" character

What this checks: on real simulator keyboards, a `|` (U+007C) or `｜` (U+FF5C) never stays in a field and never reaches an export. Unit tests (`tests/pipe-guard.test.js`, `tests/export-pipe-fuzz.test.js`) and Playwright (`e2e/reserved-pipe.spec.js`) cover the code paths. This plan covers what only a real on-screen keyboard and OS can do.

Rule under test:

- In the field: every `|` and `｜` becomes `/`. The caret stays right after the replaced character.
- Above the field (over its label): the message `| is reserved by the app. Used / instead.` in the warning colour, on a warning-tinted box. Where there is no room above (the typed sample ID at the top of the scanner panel) it is below the field, in a gap kept free for it. It stays at least 4 s, then goes away when you type another character in that field; it goes at once when you leave the field. Showing or hiding it never moves any other element: a Save or Submit button being tapped stays still.
- Code paths (scanner, template import, draft restore): `/` with no message.
- In the CSV and SQLite files: the only `|` characters are the ` | ` separators inside `misc_param`. `｜` never appears.

Dictation: NOT TESTABLE on simulators (neither iOS Simulator nor the Android emulator has a working microphone route for dictation). Test it on a physical phone before a public release.

## 0. Setup (once)

1. App URL: the GitHub Pages build of the branch under test, or a LAN URL of `node e2e/app-server.js <port>` started by the tester. HTTPS is needed for the camera step only.
2. Make the test files on the host (repo root):
   - QR code: `npx --yes qrcode -o pipe-qr.png "LAKE|S-001｜A"`
   - Template file `pipe-template.json`:
     ```json
     { "format": "ednalite-template", "version": 1, "title": "Import|Lake", "templateId": "custom",
       "fields": [ { "key": "notes|k", "label": "Notes|A", "type": "choice", "status": "optional", "options": ["calm|wind", "rain｜hail"] } ] }
     ```
3. Save the export checker below as `check-pipes.mjs` in the repo root (it uses the repo's papaparse and sql.js):
   ```js
   import { readFileSync } from 'node:fs';
   import { createRequire } from 'node:module';
   const require = createRequire(`${process.cwd()}/package.json`);
   const Papa = require('papaparse');
   const initSqlJs = require('sql.js');
   const PIPE = /[|｜]/;
   /** Checks one table; returns the misc_param separator count. */
   function check(columns, rows, file) {
     let seps = 0;
     for (const row of rows) columns.forEach((c, i) => {
       const v = row[i] == null ? '' : String(row[i]);
       if (c !== 'misc_param') { if (PIPE.test(v)) throw new Error(`${file}: "|" in ${c}: ${v}`); return; }
       if (!v) return;
       const parts = v.split(' | ');
       seps += parts.length - 1;
       parts.forEach((p) => { if (PIPE.test(p)) throw new Error(`${file}: "|" inside misc_param entry: ${p}`); });
     });
     return seps;
   }
   for (const file of process.argv.slice(2)) {
     if (file.endsWith('.csv')) {
       const text = readFileSync(file, 'utf8');
       const [cols, ...rows] = Papa.parse(text, { skipEmptyLines: true }).data;
       const seps = check(cols, rows, file);
       if (text.split('|').length - 1 !== seps || text.includes('｜')) throw new Error(`${file}: stray pipe`);
     } else {
       const SQL = await initSqlJs();
       const [res] = new SQL.Database(readFileSync(file)).exec('SELECT * FROM samples');
       check(res.columns, res.values, file);
     }
     console.log(`OK ${file}`);
   }
   ```
   Run: `node check-pipes.mjs <file.csv> <file.db>`. Expected: one `OK <file>` line per file.
4. Screenshots: save each as `pipe-<platform>-<step>.png` (platform `ios` or `android`), for example `pipe-ios-1-1.png`. iOS: `xcrun simctl io booted screenshot pipe-ios-1-1.png`. Android: `adb exec-out screencap -p > pipe-android-1-1.png`.

## 1. iOS Simulator (Appium XCUITest, Safari)

Device: newest iPhone simulator in the installed Xcode. Appium capabilities: `platformName: iOS`, `appium:automationName: XCUITest`, `browserName: Safari`. Real taps on the on-screen keyboard happen in the `NATIVE_APP` context. Field values are read in the web context with `document.querySelector(...).value`.

Keyboard keys are `XCUIElementTypeKey` elements. Find a key with the predicate `type == 'XCUIElementTypeKey' AND name == '<key>'`. The symbol `|` is on the second symbol page: tap `more` (123), then the `#+=` key (name `more` again, label "symbols"), then `|`.

Before each step: Hardware keyboard OFF (Simulator menu I/O > Keyboard > uncheck Connect Hardware Keyboard), except step 1.4.

| Step | Exact action | Expected field text | Expected message | Screenshot |
| :--- | :--- | :--- | :--- | :--- |
| 1.1 | Home > New Project. Tap the title field. Tap keys `L`,`a`,`k`,`e`, then `123`, `#+=`, `\|`. | `Lake/` | Visible under the title | `pipe-ios-1-1.png` |
| 1.2 | Same field: tap `ABC`, then `x`. | `Lake/x` | Gone | `pipe-ios-1-2.png` |
| 1.3 | Pick preset Custom. Tap Add Field. In the field-name box tap `W`,`i`,`n`,`d`, `123`, `#+=`, `\|`. | `Wind/` | Visible above the field row; no other element moves | `pipe-ios-1-3.png` |
| 1.4 | Hardware keyboard ON (Shift+Cmd+K). In the field-name box press Shift+`\` on the Mac keyboard, then `N`. Then turn the hardware keyboard OFF. | `Wind//` after `\|`, then `Wind//N` | Visible after `\|`, gone after `N` | `pipe-ios-1-4.png` |
| 1.5 | Host: `printf 'a \| b' \| xcrun simctl pbcopy booted`. Long-press the field-name box, tap Paste. | `Wind//Na / b` | Visible | `pipe-ios-1-5.png` |
| 1.6 | Text replacement: Settings > General > Keyboard > Text Replacement > `+`. Phrase `x\|y`, Shortcut `zzp`. Back in Safari, tap the title field, End of text, type `zzp` then tap space. | ends with `x/y ` | Visible after the expansion | `pipe-ios-1-6.png` |
| 1.7 | Autofill: Settings > Safari > AutoFill > Use Contact Info ON, My Info = a contact whose Company is `Lab\|North`. Tap the title field and look for an AutoFill suggestion above the keyboard. | If a suggestion appears and is tapped: `Lab/North` | Visible | `pipe-ios-1-7.png` |
| 1.8 | Save the project. Dashboard > Scan Sample > Enter ID Manually. Tap the ID box: `S`, `123`, `-`, `1`, `#+=`, `\|`. | `S-1/` | Visible | `pipe-ios-1-8.png` |
| 1.9 | Tap the submit button, then Skip photo. In the first text field tap `c`,`a`,`l`,`m`, `123`, `#+=`, `\|`, then tap another field. | `calm/` | Visible after `\|`, gone after leaving | `pipe-ios-1-9.png` |
| 1.10 | Save the sample. Dashboard > Export > Export CSV > Save to Files > On My iPhone > Downloads. Repeat with Export SQLite. | - | - | `pipe-ios-1-10.png` |
| 1.11 | Host: `xcrun simctl get_app_container booted com.apple.DocumentsApp groups`. Open the `group.com.apple.FileProvider.LocalStorage` path, then `File Provider Storage/Downloads/`. Copy both files out. Run `node check-pipes.mjs <csv> <db>`. | - | - | terminal output in `pipe-ios-1-11.png` |
| 1.12 | QR code with `\|`: BLOCKED. The iOS Simulator has no camera and no way to feed an image to `getUserMedia`; the app shows its camera fallback. The decoded-text rule is covered by `tests/scanner.test.js`. Retest on a physical iPhone. | - | - | - |
| 1.13 | Template import: drag `pipe-template.json` onto the Simulator window, save it in Files > On My iPhone. In the app: More > Import Template > pick the file. | Project title `Import/Lake`; field `Notes/A`; choices `calm/wind`, `rain/hail` | None (not typed) | `pipe-ios-1-13.png` |
| 1.14 | In the imported project add one sample choosing `calm/wind`, export CSV and SQLite as in 1.10 to 1.11, run the checker. | - | - | `pipe-ios-1-14.png` |

Expected for 1.7: if Safari offers no AutoFill suggestion (the app's fields have no contact autocomplete tokens), record "N/A: no AutoFill offered" and attach the screenshot.

## 2. Android emulator (Gboard, Chrome)

Device: Pixel 7 AVD, latest Google APIs image, Gboard as the keyboard, Chrome. Do NOT use `adb shell input text` for the app's fields: it bypasses the keyboard. Use `adb shell input tap X Y` on Gboard's on-screen keys.

Find the key coordinates once per AVD: open the keyboard, take `adb exec-out screencap -p > kb.png`, and read the centre of these keys from the image:

- `?123` (bottom-left), `=\<` (left end of the third row on the symbols page), `|` (on the `=\<` page; first row), `ABC` (bottom-left on the symbols pages).

Record them as `K_123`, `K_MORE`, `K_PIPE`, `K_ABC`. Letter keys: same method.

| Step | Exact action | Expected field text | Expected message | Screenshot |
| :--- | :--- | :--- | :--- | :--- |
| 2.1 | New Project. Tap the title field. Tap `L`,`a`,`k`,`e`, then `K_123`, `K_MORE`, `K_PIPE`. | `Lake/` | Visible; the phone vibrates (emulator: no feel; check `adb logcat \| grep -i vibrat` shows a vibrate call) | `pipe-android-2-1.png` |
| 2.2 | Tap `K_ABC`, then `x`. | `Lake/x` | Gone | `pipe-android-2-2.png` |
| 2.3 | Composition: tap ` ` then `h`,`e`,`l`,`l`,`o` so Gboard shows `hello` underlined with suggestions. Then `K_123`, `K_MORE`, `K_PIPE`. | `Lake/x hello/` | Visible; the word `hello` is committed whole, not split or duplicated | `pipe-android-2-3.png` |
| 2.4 | Custom preset > Add Field. In the field-name box: `W`,`i`,`n`,`d`, `K_123`, `K_MORE`, `K_PIPE`. | `Wind/` | Visible above the field row; no other element moves | `pipe-android-2-4.png` |
| 2.5 | Clipboard: put `a \| b` on the emulator clipboard. Either copy it on the host (Extended controls > Settings > "Enable clipboard sharing" ON), or `adb shell cmd clipboard set text "a \| b"` where the image supports it. Long-press the field-name box > Paste. | `Wind/a / b` | Visible | `pipe-android-2-5.png` |
| 2.6 | Gboard clipboard strip: open Gboard's clipboard (clipboard icon in the top strip), tap the `a \| b` clip. | `Wind/a / ba / b` | Visible | `pipe-android-2-6.png` |
| 2.7 | Autofill: Chrome > Settings > Addresses and more > add an address with Organization `Lab\|North`. Tap the title field and look for a suggestion in Gboard's strip. | If offered and tapped: `Lab/North` | Visible | `pipe-android-2-7.png` |
| 2.8 | Optional full-width: Gboard > Languages > add Japanese. Switch to it, tap the symbol key and pick the full-width `｜`. | a `/` where `｜` was tapped | Visible | `pipe-android-2-8.png` |
| 2.9 | Save. Scan Sample > Enter ID Manually. ID box: `S`, `K_123`, `-`, `1`, `K_MORE`, `K_PIPE`. Submit, Skip photo. | `S-1/` | Visible before submit | `pipe-android-2-9.png` |
| 2.10 | First text field: `c`,`a`,`l`,`m`, `K_123`, `K_MORE`, `K_PIPE`, then tap another field. Save. | `calm/` | Visible, then gone after leaving | `pipe-android-2-10.png` |
| 2.11 | Export > Export CSV, then Export SQLite (Chrome downloads, or share sheet > Save). Host: `adb shell ls /sdcard/Download/`, then `adb pull /sdcard/Download/<Title>_<date>.csv` and `.db`. Run `node check-pipes.mjs <csv> <db>`. | - | - | `pipe-android-2-11.png` |
| 2.12 | QR code: start the AVD with `emulator -avd <name> -camera-back virtualscene`. Extended controls > Camera > Virtual scene images: set the Wall image to `pipe-qr.png`. In the app: Scan Sample, allow the camera, move in the virtual scene (Alt + W/A/S/D, mouse) until the wall poster fills the scan box. If the emulator build has no image setting: BLOCKED, record the emulator version. | Sample ID shown: `LAKE/S-001/A` | None (scanner route is silent) | `pipe-android-2-12.png` |
| 2.13 | Template import: `adb push pipe-template.json /sdcard/Download/`. More > Import Template > pick the file. | Title `Import/Lake`; field `Notes/A`; choices `calm/wind`, `rain/hail` | None | `pipe-android-2-13.png` |
| 2.14 | Add a sample to the imported project with `calm/wind`, export both files, pull and check as in 2.11. | - | - | `pipe-android-2-14.png` |

## 3. Message colour (both platforms)

| Step | Exact action | Expected | Screenshot |
| :--- | :--- | :--- | :--- |
| 3.1 | Settings > Theme Light. Type `\|` in the title field. | Orange-brown line, readable (light theme `#b84300`) | `pipe-<platform>-3-1.png` |
| 3.2 | Settings > Theme Dark. Type `\|` in the title field. | Orange line, readable (dark theme `#ff9800`) | `pipe-<platform>-3-2.png` |

## Pass criteria

- Every "Expected field text" matches.
- Every message shows and hides as stated. A screen reader (VoiceOver / TalkBack) reads the message once after it appears.
- `check-pipes.mjs` prints `OK` for every exported file.
- Each BLOCKED step has its reason written next to it.
