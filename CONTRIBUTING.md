# Contributing to eDNALite

Bug reports and pull requests are welcome. Open an issue in the [issue tracker](https://github.com/isruDev/eDNABook/issues) before starting non-trivial work.

## Setup

eDNALite is static files: vanilla JavaScript ES modules, HTML, and CSS. There is no build step. Node.js (18 or newer) is needed only for the tests.

```bash
git clone https://github.com/isruDev/eDNABook.git
cd eDNABook
npm install
npx playwright install chromium

# Run the app (any static file server works; the command may be python3)
python -m http.server 8080
```

Open `http://localhost:8080`. See the [README](./README.md#development) for the repository layout and the other scripts.

The service worker caches every app file, so an edit does not show up on a plain reload. Tick **Update on reload** in Chrome DevTools (Application → Service workers) or use a private window.

## Tests must pass

```bash
npm test              # unit and integration tests (Vitest)
npx playwright test   # end-to-end tests (Chromium)
```

- Write or change the failing test first, then the code.
- Both suites must pass before a pull request.
- `npx playwright test` uses port 8080. Set `E2E_PORT` to use another port: `E2E_PORT=9000 npx playwright test`.
- After a change to the export code, run `npm run examples` and commit the rebuilt files in `examples/`. `npm test` fails until they match.
- After a visible UI change, run `npm run screenshots` and commit the changed images in `docs/walkthrough/`.

## Rules

1. **Bump the service worker cache with every change to a cached file.** `sw.js` is cache-first with a versioned `CACHE_NAME`. An installed app never receives a changed file until `CACHE_NAME` changes. Before a change is deployed, run `npm run hotfix`: it runs the test suite and, only if it passes, bumps `CACHE_NAME`. Commit `sw.js` together with the change.
2. **List every new app file in `PRECACHE_ASSETS` in `sw.js`.** A file that is not listed is not available offline. `tests/sw-precache.test.js` fails when a file in `js/` or `js/views/` is missing from the list.
3. **Never change `DB_NAME` (`'edna-logger'`) in `js/db.js`.** The name identifies the IndexedDB database on every user's device. A different name hides all of their stored data.
4. **JSDoc on every function**: a description, `@param` for each parameter, `@returns` unless void, and `@throws` when it can throw. Do not use `any` in JSDoc types.
5. **Dark mode on every CSS change.** Every new or changed style must work in the dark theme as well as the light one.
6. **No build step and no framework.** Third-party libraries are vendored in `lib/`.
7. **Field labels, statuses, and pick-list values come from [docs/eDNALite_Templates.md](./docs/eDNALite_Templates.md).** `js/templates.js` must match that file; `tests/template-presets.test.js` fails when they differ.

## Commits and pull requests

- Keep each commit to one change, with a message under 80 characters and a conventional prefix (`fix:`, `feat:`, `docs:`, `test:`, `chore:`).
- Reference the issue in the pull request (`Fixes #12`).

## License

Contributions are released under the [MIT License](./LICENSE).
