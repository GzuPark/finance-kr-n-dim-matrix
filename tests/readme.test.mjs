import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const { version } = JSON.parse(await readFile(new URL('engines/rust/package/package.json', root), 'utf8'));
const tarball = `https://github.com/GzuPark/finance-kr-n-dim-matrix/releases/download/rust-v${version}/gzupark-matrix-engine-rust-${version}.tgz`;

/** The lines of a document that install a package from a URL. */
const installs = async (path) => {
  const text = await readFile(new URL(path, root), 'utf8');
  return text.split('\n').filter((line) => /^(npm install|pnpm add) https:/.test(line));
};

test('the README installs the version of the Rust package', async () => {
  assert.deepEqual(await installs('README.md'), [`npm install ${tarball}`]);
});

test('the README of the Rust package installs the version of the package', async () => {
  assert.deepEqual(await installs('engines/rust/package/README.md'), [`npm install ${tarball}`, `pnpm add ${tarball}`]);
});
