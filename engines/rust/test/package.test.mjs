import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const engine = fileURLToPath(new URL('../', import.meta.url));
const consumer = fileURLToPath(new URL('consumer/', import.meta.url));

/** Runs `command` in `cwd` and gives what it printed. Throws when it fails. */
const run = (command, args, cwd) => execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

let scratch;
let tarball;
let project;

// The package as it is released: `npm pack` of the built package, installed
// into a project outside the repository's workspace, offline.
before(async () => {
  scratch = await mkdtemp(join(tmpdir(), 'matrix-engine-rust-'));
  const packed = JSON.parse(run('npm', ['pack', join(engine, 'target/package'), '--json', '--pack-destination', scratch], scratch));
  tarball = join(scratch, packed[0].filename);
  project = join(scratch, 'consumer');
  await cp(consumer, project, { recursive: true });
  run('npm', ['install', tarball, '--offline', '--no-audit', '--no-fund', '--ignore-scripts', '--no-package-lock'], project);
});

after(async () => {
  await rm(scratch, { recursive: true, force: true });
});

test('the package holds exactly the files a release needs', () => {
  const files = run('tar', ['-tzf', tarball], scratch)
    .split('\n')
    .filter(Boolean)
    .map((name) => name.replace(/^package\//, ''))
    .sort();

  assert.deepEqual(files, [
    'LICENSE',
    'README.md',
    'THIRD_PARTY.md',
    'data/index.d.ts',
    'data/index.js',
    'matrix_wasm.d.ts',
    'matrix_wasm.js',
    'matrix_wasm_bg.wasm',
    'package.json',
    'query/matrix_wasm.d.ts',
    'query/matrix_wasm.js',
    'query/matrix_wasm_bg.wasm',
  ]);
});

test('the installed package answers a cell query, init finding the wasm next to its glue', async () => {
  const result = JSON.parse(run('node', ['cell.mjs'], project));

  assert.equal(result.status, 'resolved');
  assert.ok(result.entries.length > 0);
});
