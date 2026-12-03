import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);

test('the README installs the version of the Rust package', async () => {
  const { version } = JSON.parse(await readFile(new URL('engines/rust/package/package.json', root), 'utf8'));
  const readme = await readFile(new URL('README.md', root), 'utf8');
  const installs = readme.split('\n').filter((line) => line.startsWith('npm install https://'));
  assert.deepEqual(installs, [
    `npm install https://github.com/GzuPark/finance-kr-n-dim-matrix/releases/download/rust-v${version}/gzupark-matrix-engine-rust-${version}.tgz`,
  ]);
});
