# Third-party notices

eDNALite is released under the MIT License (see [LICENSE](./LICENSE)). The app
ships the third-party libraries below in `lib/`. Each file is an unmodified copy
of the file published in the npm package named in the table, and each library
keeps its own license. Full license texts are in [`lib/licenses/`](./lib/licenses).

| File | Library | Version | License | Copied from (npm package path) |
| --- | --- | --- | --- | --- |
| `lib/html5-qrcode.min.js` | [html5-qrcode](https://github.com/mebjas/html5-qrcode) | 2.3.8 | Apache-2.0 | `html5-qrcode.min.js` |
| `lib/idb.js` | [idb](https://github.com/jakearchibald/idb) | 8.0.3 | ISC | `build/index.js` |
| `lib/papaparse.min.js` | [Papa Parse](https://github.com/mholt/PapaParse) | 5.5.3 | MIT | `papaparse.min.js` |
| `lib/sql-wasm.js` | [sql.js](https://github.com/sql-js/sql.js) | 1.14.1 | MIT | `dist/sql-wasm.js` |
| `lib/sql-wasm.wasm` | [sql.js](https://github.com/sql-js/sql.js) | 1.14.1 | MIT | `dist/sql-wasm.wasm` |

## Copyright holders

- html5-qrcode: Copyright 2020 MINHAZ. Licensed under the Apache License,
  Version 2.0. The minified file includes a copy of
  [ZXing-js](https://github.com/zxing-js/library) (Apache-2.0, Copyright ZXing
  authors).
- idb: Copyright (c) 2016, Jake Archibald.
- Papa Parse: Copyright (c) 2015 Matthew Holt.
- sql.js: Copyright (c) 2017 sql.js authors (see
  [`lib/licenses/sql.js-AUTHORS.txt`](./lib/licenses/sql.js-AUTHORS.txt)).
  `sql-wasm.wasm` is [SQLite](https://www.sqlite.org/) 3.49.1, which is in the
  public domain, compiled to WebAssembly with
  [Emscripten](https://emscripten.org/) (MIT / University of Illinois NCSA).

## Checksums

SHA-256 of each file as committed. They equal the checksums of the same files
in the npm packages listed above.

```
660b12437b1d747e3e68b8be0685c08cb728140110ad213f167b14b66f8b1d8e  lib/html5-qrcode.min.js
b6720d6ed812254ba61009ea6b3de8bbf46a4fb5c2d5b65385c7525d18f4c80b  lib/idb.js
3553fb8bdf5b8004ce5531e6827e81c8b34e7b3992677967754544064e97b016  lib/papaparse.min.js
77d6435bac506af0e3c59636dce9d22b1b14156348bc327f41a1577f3212360f  lib/sql-wasm.js
438c88f666dc054ce4e9395f80fe9db4218b1a3c379960454880f048a7898aed  lib/sql-wasm.wasm
```

Git may convert line endings in the text files on Windows checkouts. To check a
file against the committed bytes, run
`git cat-file blob HEAD:lib/idb.js | sha256sum`.

## Updating a library

1. Set the new version in `package.json` and run `npm install`.
2. Copy the file from `node_modules/` (path in the table above) over the file in
   `lib/`.
3. Update the version, checksum, and, if it changed, the license text in this
   file and in `lib/licenses/`.
4. Run `npm run hotfix` so installed apps download the new file.

## Fonts, icons, and images

The app loads no web fonts; it uses the fonts installed on the device. The icons
in `icons/`, the screenshots in `docs/walkthrough/`, and the example data in
`examples/` were made for this project and are covered by the project license.

## Development tools

Packages under `devDependencies` in `package.json` (test runners and browser
test tools) are used only during development and are not part of the app.
