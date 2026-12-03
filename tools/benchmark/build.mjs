// Production builds of both check pages, each with its own engine's Vite config. METHOD.md "측정 대상".
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { shareOfModule } from './size.mjs';

const root = new URL('../../', import.meta.url);
const path = (relative) => fileURLToPath(new URL(relative, root));
const run = (command, args, cwd) => execFileSync(command, args, { cwd: path(cwd), stdio: 'inherit' });

/** The commands, each `[command, args, cwd]`, that build each page into `<out>/<engine>`. */
export const pageBuilds = (out) => ({
  typescript: [[path('engines/typescript/node_modules/.bin/vite'), ['build', '--outDir', `${out}/typescript`, '--emptyOutDir'], 'engines/typescript/']],
  rust: [
    [process.execPath, ['scripts/build-package.mjs'], 'engines/rust/'],
    [path('node_modules/.bin/vite'), ['build', 'engines/rust/check', '--outDir', `${out}/rust`, '--emptyOutDir'], './'],
  ],
});

/** Builds the two pages into `<out>/typescript` and `<out>/rust` and resolves to those folders. */
export function buildPages(out) {
  for (const steps of Object.values(pageBuilds(out))) for (const [command, args, cwd] of steps) run(command, args, cwd);
  return { typescript: `${out}/typescript`, rust: `${out}/rust` };
}

/** The folder whose Vite builds each page, as `buildPages` runs it. */
const PAGES = {
  typescript: { from: 'engines/typescript/', configFile: path('engines/typescript/vite.config.ts'), root: path('engines/typescript/check') },
  rust: { from: './', configFile: path('engines/rust/check/vite.config.mjs'), root: path('engines/rust/check') },
};

const viteIn = (from) => createRequire(path(`${from}package.json`));

/** The version of the Vite that builds each page. */
export const viteVersions = () =>
  Object.fromEntries(Object.entries(PAGES).map(([engine, { from }]) => [engine, viteIn(from)('vite/package.json').version]));

const importVite = (from) => import(pathToFileURL(viteIn(from).resolve('vite')).href);

const repository = path('./');
const shareOf = (id) => shareOfModule(id, repository);

/** Fails the build unless every module of a chunk, or every source of an asset, holds one share. */
const oneShare = (fileName, ids) => {
  const shares = new Set(ids.map(shareOf));
  if (shares.size !== 1) throw new Error(`${fileName} mixes the shares ${[...shares].join(', ') || '(none)'}`);
  return [...shares][0];
};

/** Records the share of each file the build writes into `shareOfFile`. An asset's sources are relative to `root`. */
const recordShares = (shareOfFile, root) => ({
  name: 'benchmark-shares',
  writeBundle(_, bundle) {
    for (const file of Object.values(bundle)) {
      const ids = file.type === 'chunk' ? file.moduleIds : file.originalFileNames.map((name) => resolve(root, name));
      shareOfFile[file.fileName] = file.fileName.endsWith('.html') ? 'page' : oneShare(file.fileName, ids);
    }
  },
});

/**
 * The pages built again with each share (data, Three.js, engine) in a chunk of its own, into `<out>/<engine>`. Run
 * after `buildPages`, which builds the Rust package. The split adds the imports between chunks, so the download is
 * measured on `buildPages` and only the shares here. Resolves to each build's folder and the share of each file in it.
 */
export async function buildShares(out) {
  const groups = ['data', 'three', 'engine'].map((name) => ({ name, test: (id) => shareOf(id) === name }));
  const built = {};
  for (const [engine, { from, ...page }] of Object.entries(PAGES)) {
    const { build } = await importVite(from);
    const shareOfFile = {};
    built[engine] = { dir: `${out}/${engine}`, shareOfFile };
    await build({
      ...page,
      logLevel: 'warn',
      plugins: [recordShares(shareOfFile, page.root)],
      build: { outDir: built[engine].dir, emptyOutDir: true, rolldownOptions: { output: { codeSplitting: { groups } } } },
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
  const { build } = await importVite('./');
  const { mkdir, writeFile } = await import('node:fs/promises');
  const built = {};
  for (const [name, source] of Object.entries(QUERY_ENTRIES)) {
    const entry = `${out}/entries/${name}.js`;
    await mkdir(`${out}/entries`, { recursive: true });
    await writeFile(entry, source);
    built[name] = `${out}/${name}`;
    await build({
      configFile: false,
      root: out,
      publicDir: false,
      logLevel: 'warn',
      build: { outDir: built[name], emptyOutDir: true, rolldownOptions: { input: entry, preserveEntrySignatures: 'strict' } },
    });
  }
  return built;
}
