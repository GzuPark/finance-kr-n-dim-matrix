import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

test('pack makes the release tarball and notes that record its size', async (t) => {
  const dest = await mkdtemp(join(tmpdir(), 'matrix-engine-rust-release-'));
  t.after(() => rm(dest, { recursive: true, force: true }));

  const { status, stdout, stderr } = release('pack', dest);

  assert.equal(status, 0, stderr);
  const tarball = join(dest, `gzupark-matrix-engine-rust-${version}.tgz`);
  assert.equal(stdout.trim(), tarball);
  const { size } = await stat(tarball);
  const notes = await readFile(join(dest, 'notes.md'), 'utf8');
  assert.match(notes, new RegExp(`${size.toLocaleString('en-US')}바이트`));
});

test('pack copies the tarball to a name without the version, for the latest-release URL', async (t) => {
  const dest = await mkdtemp(join(tmpdir(), 'matrix-engine-rust-release-'));
  t.after(() => rm(dest, { recursive: true, force: true }));

  const { status, stderr } = release('pack', dest);

  assert.equal(status, 0, stderr);
  const versioned = await readFile(join(dest, `gzupark-matrix-engine-rust-${version}.tgz`));
  const latest = await readFile(join(dest, 'gzupark-matrix-engine-rust.tgz'));
  assert.ok(latest.equals(versioned));
});
