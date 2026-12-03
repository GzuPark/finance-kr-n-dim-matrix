import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { request } from 'node:http';
import { serve } from '../../tools/benchmark/serve.mjs';

const files = {
  'index.html': '<!doctype html><title>page</title>',
  'assets/main.js': 'console.log(1);',
  'assets/engine.wasm': Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]),
  'assets/style.css': 'body{}',
};
let server;

before(async () => {
  const dir = await mkdtemp(join(tmpdir(), 'benchmark-serve-'));
  for (const [name, body] of Object.entries(files)) {
    await mkdir(join(dir, name, '..'), { recursive: true });
    await writeFile(join(dir, name), body);
  }
  server = await serve(dir);
});
after(() => server.close());

/** The response to GET `path`, its body unzipped when it came gzipped. */
const get = (path, headers = { 'accept-encoding': 'gzip' }) =>
  new Promise((resolve, reject) => {
    request(new URL(path, server.url), { headers }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => {
        const body = Buffer.concat(chunks);
        const gzipped = response.headers['content-encoding'] === 'gzip';
        resolve({ status: response.statusCode, headers: response.headers, body: gzipped ? gunzipSync(body) : body });
      });
    })
      .on('error', reject)
      .end();
  });

test('the root serves index.html', async () => {
  const response = await get('/');

  assert.equal(response.status, 200);
  assert.match(response.headers['content-type'], /^text\/html/);
  assert.equal(response.body.toString(), files['index.html']);
});

test('html, js, and wasm go gzipped to a browser that takes gzip', async () => {
  for (const path of ['/index.html', '/assets/main.js', '/assets/engine.wasm']) {
    const response = await get(path);

    assert.equal(response.headers['content-encoding'], 'gzip', path);
    assert.deepEqual(response.body, Buffer.from(files[path.slice(1)]), path);
  }
});

test('wasm goes as application/wasm so the browser can compile it while it streams', async () => {
  assert.equal((await get('/assets/engine.wasm')).headers['content-type'], 'application/wasm');
});

test('a client that does not take gzip gets the file as it is', async () => {
  const response = await get('/assets/main.js', {});

  assert.equal(response.headers['content-encoding'], undefined);
  assert.equal(response.body.toString(), files['assets/main.js']);
});

test('every response isolates the page across origins, so performance.now keeps its fine resolution', async () => {
  for (const path of ['/', '/assets/style.css', '/missing']) {
    const { headers } = await get(path);

    assert.equal(headers['cross-origin-opener-policy'], 'same-origin', path);
    assert.equal(headers['cross-origin-embedder-policy'], 'require-corp', path);
  }
});

test('a file that is not there is a 404', async () => {
  assert.equal((await get('/missing.js')).status, 404);
});

test('a path that climbs out of the served folder is a 404', async () => {
  assert.equal((await get('/%2e%2e/%2e%2e/etc/hosts')).status, 404);
});

test('a path with a broken percent escape is a 400 and the server keeps serving', async () => {
  assert.equal((await get('/%E0%A4%A')).status, 400);
  assert.equal((await get('/')).status, 200);
});

test('a file under assets/ is kept a year without asking again, because Vite names it after its content', async () => {
  for (const path of ['/assets/main.js', '/assets/engine.wasm']) {
    assert.equal((await get(path)).headers['cache-control'], 'public, max-age=31536000, immutable', path);
  }
});

test('the page itself is asked for again on every visit, so a new build reaches the browser', async () => {
  assert.equal((await get('/')).headers['cache-control'], 'no-cache');
});

test('a file the browser already has, named by its ETag, is answered 304 without a body', async () => {
  const { headers } = await get('/');
  const again = await get('/', { 'accept-encoding': 'gzip', 'if-none-match': headers.etag });

  assert.match(headers.etag, /^"[^"]+"$/);
  assert.equal(again.status, 304);
  assert.equal(again.body.length, 0);
});

test('a file whose ETag the browser does not have is sent in full', async () => {
  const response = await get('/', { 'accept-encoding': 'gzip', 'if-none-match': '"old"' });

  assert.equal(response.status, 200);
  assert.equal(response.body.toString(), files['index.html']);
});
