import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const engine = fileURLToPath(new URL('../', import.meta.url));
const repository = fileURLToPath(new URL('../../../', import.meta.url));
const consumer = fileURLToPath(new URL('consumer/', import.meta.url));
const bin = (name) => join(repository, 'node_modules', '.bin', name);

/**
 * Runs `command` in `cwd` and gives what it printed. When it fails, the error carries what it printed too, since a
 * tool such as `tsc` writes its diagnostics there and the project is deleted after the test.
 */
const run = (command, args, cwd) => {
  try {
    return execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    error.message += `\n${error.stdout ?? ''}`;
    throw error;
  }
};

let scratch;
let tarball;
let packed;
let project;

// The package as it is released: `npm pack` of the built package, installed
// into a project outside the repository's workspace, offline.
before(async () => {
  scratch = await mkdtemp(join(tmpdir(), 'matrix-engine-rust-'));
  [packed] = JSON.parse(run('npm', ['pack', join(engine, 'target/package'), '--json', '--pack-destination', scratch], scratch));
  tarball = join(scratch, packed.filename);
  project = join(scratch, 'consumer');
  await cp(consumer, project, { recursive: true });
  run('npm', ['install', tarball, '--offline', '--no-audit', '--no-fund', '--ignore-scripts', '--no-package-lock'], project);
});

after(async () => {
  if (scratch) await rm(scratch, { recursive: true, force: true });
});

test('the package holds exactly the files a release needs', (t) => {
  // RUST_PACKAGE.md "크기": recorded, not bounded, until the renderer settles it.
  t.diagnostic(`package ${packed.size} bytes, unpacked ${packed.unpackedSize} bytes`);
  const files = run('tar', ['-tzf', tarball], scratch)
    .split('\n')
    .filter(Boolean)
    .map((name) => name.replace(/^package\//, ''))
    // wasm-bindgen names the folder of the error classes after a hash of the crate.
    .map((name) => name.replace(/\/matrix-wasm-[0-9a-f]+\//, '/matrix-wasm-<hash>/'))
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
    'query/snippets/matrix-wasm-<hash>/js/errors.js',
    'snippets/matrix-wasm-<hash>/js/errors.js',
  ]);
});

test('both entries of the installed package run, init finding each wasm next to its glue', async () => {
  const { cell, accounts } = JSON.parse(run('node', ['--import', './browser.mjs', 'cell.mjs'], project));

  assert.equal(cell.status, 'resolved');
  assert.ok(cell.entries.length > 0);
  assert.ok(accounts.length > 0, 'the engine of the main entry starts');
});

test('every js example in the README of the installed package runs', async () => {
  const readme = await readFile(join(project, 'node_modules', '@gzupark', 'matrix-engine-rust', 'README.md'), 'utf8');
  const examples = [...readme.matchAll(/^```js\n([\s\S]*?)^```$/gm)].map((match) => match[1]);
  assert.ok(examples.length > 0, 'the README has examples');

  for (const [index, code] of examples.entries()) {
    const file = join(project, `example-${index}.mjs`);
    await writeFile(file, code);
    try {
      run('node', ['--import', './browser.mjs', file], project);
    } catch (error) {
      error.message = `example ${index} of the README failed:\n${code}\n${error.message}\n${error.stderr ?? ''}`;
      throw error;
    }
  }
});

test('a bundler build of the installed package emits the wasm of each entry and points the glue at it', async () => {
  run(bin('vite'), ['build', '--logLevel', 'error'], project);

  const assets = await readdir(join(project, 'dist', 'assets'));
  const wasm = assets.filter((name) => name.endsWith('.wasm'));
  assert.equal(wasm.length, 2, 'one wasm for each entry');
  const scripts = await Promise.all(assets.filter((name) => name.endsWith('.js')).map((name) => readFile(join(project, 'dist', 'assets', name), 'utf8')));
  for (const name of wasm) assert.ok(scripts.some((script) => script.includes(name)), `the glue names ${name}`);
});

test('the declarations of the installed package type check', () => {
  run(bin('tsc'), ['-p', 'tsconfig.json'], project);
});
