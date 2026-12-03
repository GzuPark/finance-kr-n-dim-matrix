// The local server METHOD.md "결정" asks for: gzip for html, js, and wasm, wasm as application/wasm, the headers
// that isolate the page across origins, and the cache headers of a deployment.
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { extname, join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
};
const GZIPPED = new Set(['.html', '.js', '.wasm']);
/** How a deployment would cache: Vite names what it puts in assets/ after its content, so only the page asks again. */
const cacheFor = (path) => (path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
const ISOLATED = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' };

/**
 * Every file under `dir` by its URL path, read and compressed once here so that no request waits on the disk or on
 * zlib while it is measured.
 */
async function load(dir) {
  const files = new Map();
  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    const body = await readFile(path);
    const type = extname(path);
    files.set(`/${relative(dir, path).split('\\').join('/')}`, {
      type: TYPES[type] ?? 'application/octet-stream',
      body,
      etag: `"${createHash('sha256').update(body).digest('base64url').slice(0, 16)}"`,
      gzipped: GZIPPED.has(type) ? gzipSync(body, { level: 9 }) : undefined,
    });
  }
  return files;
}

/** Serves `dir` on a free port of 127.0.0.1. Resolves to its `url` and `close()`. */
export async function serve(dir) {
  const files = await load(dir);
  const server = createServer((request, response) => {
    let path;
    try {
      path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    } catch {
      response.writeHead(400, ISOLATED).end();
      return;
    }
    const served = path.endsWith('/') ? `${path}index.html` : path;
    const file = files.get(served);
    if (!file) {
      response.writeHead(404, ISOLATED).end();
      return;
    }
    const cached = { ...ISOLATED, 'cache-control': cacheFor(served), etag: file.etag, vary: 'accept-encoding' };
    if (request.headers['if-none-match'] === file.etag) {
      response.writeHead(304, cached).end();
      return;
    }
    const gzip = file.gzipped && /\bgzip\b/.test(request.headers['accept-encoding'] ?? '');
    response.writeHead(200, { ...cached, 'content-type': file.type, ...(gzip && { 'content-encoding': 'gzip' }) });
    response.end(gzip ? file.gzipped : file.body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}/`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
