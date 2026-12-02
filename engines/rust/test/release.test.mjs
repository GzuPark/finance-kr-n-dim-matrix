import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/release.mjs', import.meta.url));
const { version } = JSON.parse(await readFile(new URL('../package/package.json', import.meta.url), 'utf8'));

/** Runs the release script as the workflow does, and gives its exit status and what it printed. */
const release = (...args) => spawnSync('node', [script, ...args], { encoding: 'utf8' });

test('a tag naming the package version is accepted', () => {
  const { status, stderr } = release('version', `rust-v${version}`);

  assert.equal(status, 0, stderr);
});

test('a tag naming another version is refused, naming both versions', () => {
  const { status, stderr } = release('version', 'rust-v99.0.0');

  assert.notEqual(status, 0);
  assert.match(stderr, /99\.0\.0/);
  assert.match(stderr, new RegExp(version.replaceAll('.', '\\.')));
});

test('a tag without the rust-v prefix is refused', () => {
  const { status, stderr } = release('version', `v${version}`);

  assert.notEqual(status, 0);
  assert.match(stderr, /rust-v/);
});
