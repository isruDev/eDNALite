import { defineConfig } from 'vitest/config';
import { packageFile } from './tests/support/package-file.js';

// The app loads its UMD libraries from lib/ as script globals. Tests import the
// same paths, which resolve to the npm packages those files are copied from.
export default defineConfig({
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.js'],
    globals: false,
    exclude: ['e2e/**', 'node_modules/**', '.playwright-mcp/**', '.claude/**'],
  },
  resolve: {
    alias: [
      { find: /.*\/lib\/html5-qrcode\.min\.js$/, replacement: packageFile('html5-qrcode', 'esm/index.js') },
      { find: /.*\/lib\/papaparse\.min\.js$/, replacement: packageFile('papaparse', 'papaparse.min.js') },
      { find: /.*\/lib\/sql-wasm\.js$/, replacement: packageFile('sql.js', 'dist/sql-wasm.js') },
    ],
  },
});
