// Production builds of both check pages, each with its own engine's Vite config. METHOD.md "측정 대상".
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
const path = (relative) => fileURLToPath(new URL(relative, root));
const run = (command, args, cwd) => execFileSync(command, args, { cwd: path(cwd), stdio: 'inherit' });

/** Builds the two pages into `<out>/typescript` and `<out>/rust` and resolves to those folders. */
export function buildPages(out) {
  const pages = { typescript: `${out}/typescript`, rust: `${out}/rust` };
  run(path('engines/typescript/node_modules/.bin/vite'), ['build', '--outDir', pages.typescript, '--emptyOutDir'], 'engines/typescript/');
  run(process.execPath, ['scripts/build-package.mjs'], 'engines/rust/');
  run(path('node_modules/.bin/vite'), ['build', 'engines/rust/check', '--outDir', pages.rust, '--emptyOutDir'], './');
  return pages;
}
