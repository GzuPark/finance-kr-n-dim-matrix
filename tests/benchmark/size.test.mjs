import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { brotli, filesIn, gzip, shareOf, sharesOf, sizes, totalOf } from '../../tools/benchmark/size.mjs';

test('a file is sized as it is, gzipped, and brotli-compressed, the streams giving the file back', () => {
  const body = Buffer.from('같은 글자 '.repeat(200));

  assert.deepEqual(gunzipSync(gzip(body)), body);
  assert.deepEqual(brotliDecompressSync(brotli(body)), body);
  assert.deepEqual(sizes(body), { raw: body.length, gzip: gzip(body).length, brotli: brotli(body).length });
  assert.ok(sizes(body).gzip < body.length);
});

test('a build is sized file by file, by its path in the build, leaving out source maps', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'benchmark-size-'));
  await mkdir(join(dir, 'assets'));
  await writeFile(join(dir, 'index.html'), '<!doctype html>');
  await writeFile(join(dir, 'assets/index-a1.js'), 'export {};');
  await writeFile(join(dir, 'assets/index-a1.js.map'), '{}');

  const files = await filesIn(dir);

  assert.deepEqual(
    files.map((file) => file.path),
    ['assets/index-a1.js', 'index.html'],
  );
  assert.deepEqual(files[1], { path: 'index.html', ...sizes(Buffer.from('<!doctype html>')) });
});

test('a file of the split build belongs to the share its chunk is named for, and the html and entry to the page', () => {
  assert.equal(shareOf('assets/data-Ch6D7CD5.js'), 'data');
  assert.equal(shareOf('assets/engine-Ba9SE7UI.js'), 'engine');
  assert.equal(shareOf('assets/three-B8FYeInx.js'), 'three');
  assert.equal(shareOf('assets/matrix_wasm_bg-CRD3MXyK.wasm'), 'engine');
  assert.equal(shareOf('assets/index-CQ95JYe4.js'), 'page');
  assert.equal(shareOf('index.html'), 'page');
});

test('the shares add up the files that belong to them', () => {
  const files = [
    { path: 'assets/engine-a.js', raw: 10, gzip: 4, brotli: 3 },
    { path: 'assets/m_bg-b.wasm', raw: 100, gzip: 40, brotli: 30 },
    { path: 'index.html', raw: 5, gzip: 2, brotli: 1 },
  ];

  assert.deepEqual(sharesOf(files), {
    engine: { raw: 110, gzip: 44, brotli: 33 },
    page: { raw: 5, gzip: 2, brotli: 1 },
  });
});

test('the total of a build adds up all its files', () => {
  const files = [
    { path: 'a.js', raw: 10, gzip: 4, brotli: 3 },
    { path: 'b.wasm', raw: 100, gzip: 40, brotli: 30 },
  ];

  assert.deepEqual(totalOf(files), { raw: 110, gzip: 44, brotli: 33 });
  assert.deepEqual(totalOf([]), { raw: 0, gzip: 0, brotli: 0 });
});
