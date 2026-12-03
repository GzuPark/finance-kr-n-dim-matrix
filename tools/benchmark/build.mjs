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

/** The chunk each share goes to in `buildShares`. `size.mjs` reads the share back from the chunk's name. */
const GROUPS = [
  { name: 'data', test: /[\\/]data[\\/]/ },
  { name: 'three', test: /[\\/]node_modules[\\/].*[\\/]three[\\/]/ },
  { name: 'engine', test: /engines[\\/]typescript[\\/]src[\\/]|target[\\/]package[\\/](matrix_wasm\.js|snippets[\\/])/ },
];

/** The config file and the root of each page's own build. */
const PAGES = {
  typescript: { configFile: path('engines/typescript/vite.config.ts'), root: path('engines/typescript/check') },
  rust: { configFile: path('engines/rust/check/vite.config.mjs'), root: path('engines/rust/check') },
};

/**
 * The pages built again with each share (data, Three.js, engine) in a chunk of its own, into `<out>/<engine>`. Run
 * after `buildPages`, which builds the Rust package. The split adds the imports between chunks, so the download is
 * measured on `buildPages` and only the shares here.
 */
export async function buildShares(out) {
  const { build } = await import('vite');
  const built = {};
  for (const [engine, page] of Object.entries(PAGES)) {
    built[engine] = `${out}/${engine}`;
    await build({
      ...page,
      logLevel: 'warn',
      build: { outDir: built[engine], emptyOutDir: true, rolldownOptions: { output: { codeSplitting: { groups: GROUPS } } } },
    });
  }
  return built;
}

/** What a project that only queries imports from each engine. */
const QUERY_ENTRIES = {
  typescript: `export { createMatrix, DataError, QueryError } from ${JSON.stringify(path('engines/typescript/src/query/index.ts'))};
export { createView } from ${JSON.stringify(path('engines/typescript/src/view/index.ts'))};
`,
  'typescript-index': `export { createMatrix, createView, DataError, QueryError } from ${JSON.stringify(path('engines/typescript/src/index.ts'))};
`,
  rust: `export { default, createMatrix, createView, DataError, QueryError } from ${JSON.stringify(path('engines/rust/target/package/query/matrix_wasm.js'))};
`,
};

/** Each entry of `QUERY_ENTRIES` bundled and minified as a page would bundle it, into `<out>/<name>`. */
export async function buildQueries(out) {
  const { build } = await import('vite');
  const { mkdir, writeFile } = await import('node:fs/promises');
  const built = {};
  for (const [name, source] of Object.entries(QUERY_ENTRIES)) {
    const entry = `${out}/entries/${name}.js`;
    await mkdir(`${out}/entries`, { recursive: true });
    await writeFile(entry, source);
    built[name] = `${out}/${name}`;
    await build({
      configFile: false,
      logLevel: 'warn',
      build: { outDir: built[name], emptyOutDir: true, rolldownOptions: { input: entry, preserveEntrySignatures: 'strict' } },
    });
  }
  return built;
}
