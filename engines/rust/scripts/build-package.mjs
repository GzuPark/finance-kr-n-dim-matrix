// Builds crates/wasm and assembles the npm package in target/package, in the
// shape docs/architecture/RUST_PACKAGE.md gives. Tests under test/ import the
// package by name through test/node_modules.
import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const engine = new URL('../', import.meta.url);
const repository = new URL('../../', engine);
const path = (url) => fileURLToPath(url);
const built = new URL('target/wasm-pack/', engine);
const out = new URL('target/package/', engine);

// The wasm-pack the root `pnpm install` put in place, so the script needs no global install or `pnpm run`.
const wasmPack = path(new URL('node_modules/.bin/wasm-pack', repository));

/** Builds crates/wasm into `dir` with `cargoArgs` passed on to cargo. */
const build = (dir, cargoArgs) =>
  execFileSync(
    wasmPack,
    ['build', 'crates/wasm', '--release', '--target', 'web', '--no-pack', '--out-dir', path(dir), '--out-name', 'matrix_wasm', '--', ...cargoArgs],
    { cwd: path(engine), stdio: 'inherit' },
  );
const full = new URL('full/', built);
const query = new URL('query/', built);
build(full, []);
build(query, ['--no-default-features']);

await rm(out, { recursive: true, force: true });
await mkdir(new URL('query/', out), { recursive: true });
await mkdir(new URL('data/', out), { recursive: true });

// `.` is the build with the cube; `./query` has only the queries. RUST_PACKAGE.md "조회만 쓰는 진입점".
for (const [from, dir] of [[full, ''], [query, 'query/']]) {
  for (const name of ['matrix_wasm.d.ts', 'matrix_wasm_bg.wasm']) {
    await cp(new URL(name, from), new URL(`${dir}${name}`, out));
  }
  await cp(new URL('snippets/', from), new URL(`${dir}snippets/`, out), { recursive: true });
  // The entry exports the error classes the wasm build imports, so a caller's `instanceof` holds. RUST_ENGINE.md "오류".
  const entry = await readFile(new URL('matrix_wasm.js', from), 'utf8');
  const errors = entry.match(/^import \{[^}]*\} from '(\.\/snippets\/[^']+\/errors\.js)';$/m);
  if (!errors) throw new Error('the wasm build does not import the error classes');
  await writeFile(new URL(`${dir}matrix_wasm.js`, out), `${entry}\nexport { DataError, QueryError } from '${errors[1]}';\n`);
}

const data = new URL('data/', repository);
const parsed = async (name) => JSON.parse(await readFile(new URL(name, data), 'utf8'));
const rules = {};
for (const name of (await readdir(new URL('rules/', data))).filter((name) => name.endsWith('.json')).sort()) {
  rules[`rules/${name}`] = await parsed(`rules/${name}`);
}
const dataset = { taxonomy: await parsed('taxonomy.json'), sources: await parsed('sources.json'), rules };
await writeFile(new URL('data/index.js', out), `export default ${JSON.stringify(dataset)};\n`);
await writeFile(
  new URL('data/index.d.ts', out),
  "import type { Dataset } from '../query/matrix_wasm.js';\n\ndeclare const data: Dataset;\nexport default data;\n",
);

await cp(new URL('package/package.json', engine), new URL('package.json', out));
await cp(new URL('package/README.md', engine), new URL('README.md', out));
await cp(new URL('LICENSE', repository), new URL('LICENSE', out));
await cp(new URL('docs/data/THIRD_PARTY.md', repository), new URL('THIRD_PARTY.md', out));

const link = new URL('test/node_modules/@gzupark/matrix-engine-rust', engine);
await rm(link, { recursive: true, force: true });
await mkdir(new URL('./', link), { recursive: true });
await symlink(path(out), path(link), 'dir');
