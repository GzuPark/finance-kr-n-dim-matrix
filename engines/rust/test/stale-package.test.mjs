import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/stale-package.mjs', import.meta.url));

/** Runs the check on `engine`, as a package script does, and gives its exit status and what it printed. */
const check = (engine) => spawnSync('node', [script, engine], { encoding: 'utf8' });

/** An engine folder with one source file, and the package built at `builtAt` when it is given. */
async function engineWith({ sourceAt, builtAt }) {
  const engine = await mkdtemp(join(tmpdir(), 'stale-package-'));
  await mkdir(join(engine, 'crates/query/src'), { recursive: true });
  const source = join(engine, 'crates/query/src/lib.rs');
  await writeFile(source, '');
  await utimes(source, sourceAt, sourceAt);
  if (builtAt !== undefined) {
    await mkdir(join(engine, 'target/package'), { recursive: true });
    const wasm = join(engine, 'target/package/matrix_wasm_bg.wasm');
    await writeFile(wasm, '');
    await utimes(wasm, builtAt, builtAt);
  }
  return engine;
}

test('a package built after every source passes', async (t) => {
  const engine = await engineWith({ sourceAt: 1000, builtAt: 2000 });
  t.after(() => rm(engine, { recursive: true }));

  assert.equal(check(engine).status, 0);
});

test('a package older than a source fails, naming the source and the command that builds it', async (t) => {
  const engine = await engineWith({ sourceAt: 2000, builtAt: 1000 });
  t.after(() => rm(engine, { recursive: true }));
  const { status, stderr } = check(engine);

  assert.notEqual(status, 0);
  assert.match(stderr, /lib\.rs/);
  assert.match(stderr, /pnpm run build:rust/);
});

test('a package not built yet fails, naming the command that builds it', async (t) => {
  const engine = await engineWith({ sourceAt: 1000 });
  t.after(() => rm(engine, { recursive: true }));
  const { status, stderr } = check(engine);

  assert.notEqual(status, 0);
  assert.match(stderr, /pnpm run build:rust/);
});
