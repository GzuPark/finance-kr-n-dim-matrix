// Whether target/package is older than the files it is built from: the Rust
// sources, and the repository's data and notices that the package bundles. A
// page or test that loads the package by its name runs whatever build is
// there, so it stops on an old one instead of running the old engine.
// `node stale-package.mjs [engine folder]` exits 1 with the reason.
import { glob, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCES = [
  'crates/**', 'package/**', 'scripts/build-package.mjs', 'Cargo.*',
  '../../data/**', '../../LICENSE', '../../docs/data/THIRD_PARTY.md',
];
const BUILD = 'Run `pnpm run build:rust` at the repository root to build it.';

/** Why the package in `engine` cannot be used as built, or `undefined` when it can. */
export async function stalePackage(engine = fileURLToPath(new URL('../', import.meta.url))) {
  const built = join(engine, 'target/package/matrix_wasm_bg.wasm');
  const builtAt = await stat(built).then(({ mtimeMs }) => mtimeMs, () => undefined);
  if (builtAt === undefined) return `${built} is not built. ${BUILD}`;
  for await (const file of glob(SOURCES, { cwd: engine, withFileTypes: true })) {
    if (file.isFile() && (await stat(join(file.parentPath, file.name))).mtimeMs > builtAt) {
      return `${join(engine, 'target/package')} is older than ${file.name}. ${BUILD}`;
    }
  }
  return undefined;
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const problem = await stalePackage(process.argv[2]);
  if (problem !== undefined) {
    console.error(problem);
    process.exitCode = 1;
  }
}
