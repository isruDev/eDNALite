// e2e/app-server.js
// Static web server for the app, used by the Playwright suite.
// Run as a script (`node e2e/app-server.js <port>`) it is the suite's web server;
// imported, startAppServer() gives a test its own server that it can stop.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Content types of the files the app serves, by file extension. */
const CONTENT_TYPES = Object.freeze({
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.md': 'text/markdown',
});

/** Folder the server serves: the repo root. */
const ROOT = fileURLToPath(new URL('..', import.meta.url));

/**
 * Answers one request with a file from the repo root.
 *
 * @param {import('node:http').IncomingMessage} request - The request.
 * @param {import('node:http').ServerResponse} response - The response to fill.
 * @returns {Promise<void>} Resolves when the response has ended.
 * @remarks A path that ends in '/' gets its index.html. A missing file, or a
 * path outside the repo root, gets 404.
 */
async function serveFile(request, response) {
  const { pathname } = new URL(request.url, 'http://localhost');
  const relative = decodeURIComponent(pathname.endsWith('/') ? `${pathname}index.html` : pathname);
  const file = join(ROOT, relative);
  try {
    if (!file.startsWith(ROOT)) throw new Error('outside the app folder');
    const body = await readFile(file);
    response.writeHead(200, { 'content-type': CONTENT_TYPES[extname(file)] ?? 'application/octet-stream' });
    response.end(body);
  } catch {
    response.writeHead(404);
    response.end();
  }
}

/**
 * Serves the app from the repo root on localhost.
 *
 * @param {number} [port=0] - Port to listen on. 0 picks a free port.
 * @returns {Promise<{ origin: string, stop: () => Promise<void> }>} The server's
 *   origin (for example 'http://localhost:51234') and a function that closes
 *   the server and its open connections. Calling stop() again does nothing.
 * @throws {Error} If the port is in use.
 * @remarks Any localhost port is a secure context, so the service worker registers.
 * @example
 * const server = await startAppServer();
 * await page.goto(server.origin);
 * await server.stop(); // the app is now offline
 */
export async function startAppServer(port = 0) {
  const server = createServer(serveFile);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, 'localhost', resolve);
  });
  let stopped = false;
  return {
    origin: `http://localhost:${server.address().port}`,
    stop: async () => {
      if (stopped) return;
      stopped = true;
      server.closeAllConnections();
      await new Promise((resolve) => { server.close(resolve); });
    },
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.argv[2]);
  if (!Number.isInteger(port) || port <= 0) {
    console.error('Usage: node e2e/app-server.js <port>');
    process.exit(1);
  }
  const { origin } = await startAppServer(port);
  console.log(`Serving the app at ${origin}`);
}
