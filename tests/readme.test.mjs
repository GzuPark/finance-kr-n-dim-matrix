import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
// The release attaches the tarball under this name too, so this URL always gives the latest release. RUST_PACKAGE.md "릴리스".
const latest = 'https://github.com/GzuPark/finance-kr-n-dim-matrix/releases/latest/download/gzupark-matrix-engine-rust.tgz';

/** The lines of a document that install a package from a URL. */
const installs = async (path) => {
  const text = await readFile(new URL(path, root), 'utf8');
  return text.split('\n').filter((line) => /^(npm install|pnpm add) https:/.test(line));
};

test('the README installs the latest release of the Rust package', async () => {
  assert.deepEqual(await installs('README.md'), [`npm install ${latest}`]);
});

test('the README of the Rust package installs the latest release', async () => {
  assert.deepEqual(await installs('engines/rust/package/README.md'), [`npm install ${latest}`, `pnpm add ${latest}`]);
});
