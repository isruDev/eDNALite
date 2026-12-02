// Locates files inside installed npm packages for the test setup.
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire(import.meta.url);

/**
 * Finds a file inside an installed npm package.
 *
 * @param {string} packageName - Name of the package, for example 'papaparse'.
 * @param {string} file - Path of the file relative to the package root.
 * @returns {string} Absolute path of the file.
 * @throws {Error} If no node_modules folder on the lookup path holds the file.
 * @remarks Searches every node_modules folder Node would search, so a git
 * worktree finds the packages installed in the main checkout. Reads the
 * folders directly because some packages do not export the files needed here.
 * @example
 * packageFile('sql.js', 'dist/sql-wasm.wasm'); // '/repo/node_modules/sql.js/dist/sql-wasm.wasm'
 */
export function packageFile(packageName, file) {
  for (const modulesDir of require.resolve.paths(packageName) ?? []) {
    const candidate = join(modulesDir, packageName, file);
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(`Cannot find ${file} in the "${packageName}" package. Run "npm install" and try again.`);
}

/**
 * Absolute path of the sql.js WASM binary.
 *
 * @returns {string} Path to pass to sql.js through its locateFile option.
 * @example
 * const bytes = await generateSQLite(project, samples, locateSqlWasm);
 */
export function locateSqlWasm() {
  return packageFile('sql.js', 'dist/sql-wasm.wasm');
}
