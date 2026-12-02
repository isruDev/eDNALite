# Contributing to eDNALite

Bug reports and pull requests are welcome. For a change larger than a small fix, open an issue in the [issue tracker](https://github.com/isruDev/eDNABook/issues) before you start, so the scope is agreed.

## Setup

eDNALite is static files: JavaScript modules, HTML, and CSS. There is no build step. Node.js (18 or newer) is needed only for the tests.

```bash
git clone https://github.com/isruDev/eDNABook.git
cd eDNABook
npm install
npx playwright install chromium

# Run the app. Any static file server works. On macOS and Linux the command can be python3.
python -m http.server 8080
```

Open `http://localhost:8080`. The [README](./README.md#development) has the repository layout and the other scripts.

The service worker (`sw.js`) stores the app files for offline use and serves the stored copy of every file. An edit does not show on a normal reload. Select **Update on reload** in Chrome DevTools (Application → Service workers), or use a private window.

## Tests

```bash
npm test              # unit and integration tests (Vitest), in tests/
npx playwright test   # end-to-end tests (Playwright, Chromium), in e2e/
```

- Write the test first. Add or change a test, run it and see it fail, then write the code that makes it pass.
- Both suites must pass before you open a pull request.
- `npx playwright test` starts a server on port 8080, or uses the server that already runs there. To use a different port in bash: `E2E_PORT=9000 npx playwright test`. In PowerShell, run `$env:E2E_PORT = 9000` first.
- An end-to-end test file imports `test` and `expect` from `e2e/helpers.js`. That `test` fails when the page logs a console error or throws an error.

Some files are made from the code. Make them again when the code changes:

- After a change to the export code, run `npm run examples` and commit the rebuilt files in `examples/`. `npm test` fails until the files match.
- After a change that is visible in the UI, run `npm run screenshots` and commit the changed images in `docs/walkthrough/`. The script always uses port 8080. Images 05, 07, and 08 show the current date and time, so they differ on every run. Commit them only when the UI changed.

## Rules

1. **Change the service worker cache name with every change to an app file.** `sw.js` serves stored files first, from a cache named by `CACHE_NAME`. An installed app does not get a changed file until `CACHE_NAME` changes. Before a change is deployed, run `npm run hotfix`. It runs `npm test` and, if the tests pass, increases `CACHE_NAME` by one. Commit `sw.js` together with the change.
2. **List every new app file in `PRECACHE_ASSETS` in `sw.js`.** A file that is not in the list is not available offline. `tests/sw-precache.test.js` fails when a file in `js/` or `js/views/` is not in the list.
3. **Do not change `DB_NAME` (`'edna-logger'`) in `js/db.js`.** The name identifies the IndexedDB database on every user's device. A different name hides all of their stored data.
4. **Write JSDoc for every function**: a description, `@param` for each parameter, `@returns` unless the function returns nothing, and `@throws` when it can throw. Do not use `any` in JSDoc types.
5. **Cover the dark theme in every CSS change.** Every new or changed style must work in the dark theme and in the light theme. Check both under **More → Settings → Theme**.
6. **No build step and no framework.** Third-party libraries are copied into `lib/`.
7. **Take field labels, statuses, and pick-list values from [docs/eDNALite_Templates.md](./docs/eDNALite_Templates.md).** `js/templates.js` must match that file. `tests/template-presets.test.js` fails when they differ.
8. **Tell the update when a form has unsaved input.** A new app version reloads the page by itself unless `hasUnsavedInput()` in `js/unsaved-input.js` returns true. Typing into a field inside a `<form>` counts until the screen changes. A form that holds other unsaved data (a scanned ID, a photo) calls `registerUnsavedInputCheck(() => boolean)` when it renders, and calls the returned function when it is saved or left. After a save that stays on the same screen, call `markInputSaved()`.

## Commits and pull requests

- Make one change in each commit. Keep the message under 80 characters and start it with a type: `fix:`, `feat:`, `docs:`, `test:`, or `chore:`.
- Reference the issue in the pull request (`Fixes #12`).

## License

Contributions are released under the [MIT License](./LICENSE).
