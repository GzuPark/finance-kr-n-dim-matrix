import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { brotli, filesIn, gzip, shareOfModule, sharesOf, sizes, totalOf } from '../../tools/benchmark/size.mjs';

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

const root = '/Volumes/data/repo/';

test('a module belongs to the share of where it sits in the repository', () => {
  assert.equal(shareOfModule(`${root}data/rules/fees.json`, root), 'data');
  assert.equal(shareOfModule(`${root}engines/rust/target/package/data/index.js`, root), 'data');
  assert.equal(shareOfModule(`${root}node_modules/.pnpm/three@0.187.0/node_modules/three/build/three.core.js`, root), 'three');
  assert.equal(shareOfModule(`${root}engines/typescript/src/view/view.ts`, root), 'engine');
  assert.equal(shareOfModule(`${root}engines/rust/target/package/matrix_wasm.js`, root), 'engine');
  assert.equal(shareOfModule(`${root}engines/rust/target/package/matrix_wasm_bg.wasm`, root), 'engine');
  assert.equal(shareOfModule(`${root}engines/rust/target/package/snippets/matrix-wasm-1/src/errors.js`, root), 'engine');
});

test('a data folder outside the repository or inside a package is not the data share', () => {
  assert.equal(shareOfModule(`${root}engines/typescript/check/main.ts`, root), 'page');
  assert.equal(shareOfModule(`${root}node_modules/.pnpm/some@1/node_modules/some/data/x.js`, root), 'page');
  assert.equal(shareOfModule('\0vite/modulepreload-polyfill.js', root), 'page');
});

test('the shares add up the files that belong to them', () => {
  const files = [
    { path: 'assets/a.js', raw: 10, gzip: 4, brotli: 3 },
    { path: 'assets/m_bg-b.wasm', raw: 100, gzip: 40, brotli: 30 },
    { path: 'index.html', raw: 5, gzip: 2, brotli: 1 },
  ];
  const shareOfFile = { 'assets/a.js': 'engine', 'assets/m_bg-b.wasm': 'engine', 'index.html': 'page' };

  assert.deepEqual(sharesOf(files, shareOfFile), {
    engine: { raw: 110, gzip: 44, brotli: 33 },
    page: { raw: 5, gzip: 2, brotli: 1 },
  });
});

test('a file the split build did not place is not counted in any share', () => {
  assert.throws(() => sharesOf([{ path: 'assets/x.js', raw: 1, gzip: 1, brotli: 1 }], {}), /assets\/x\.js/);
});

test('the total of a build adds up all its files', () => {
  const files = [
    { path: 'a.js', raw: 10, gzip: 4, brotli: 3 },
    { path: 'b.wasm', raw: 100, gzip: 40, brotli: 30 },
  ];

  assert.deepEqual(totalOf(files), { raw: 110, gzip: 44, brotli: 33 });
  assert.deepEqual(totalOf([]), { raw: 0, gzip: 0, brotli: 0 });
});
