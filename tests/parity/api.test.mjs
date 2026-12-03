import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { glob, readFile, readdir, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// docs/benchmark/PARITY.md "공개 API".
const root = new URL('../../', import.meta.url);
const built = new URL('engines/rust/target/package/', root);

// `pnpm run test:rust` builds the package this file reads. Run alone, the file would read a build older than the code.
const sources = ['crates/**', 'package/**', 'scripts/build-package.mjs', 'Cargo.*'];
const engine = fileURLToPath(new URL('engines/rust/', root));
const builtAt = (await stat(new URL('matrix_wasm_bg.wasm', built))).mtimeMs;
for await (const file of glob(sources, { cwd: engine, withFileTypes: true })) {
  if (file.isFile() && (await stat(`${file.parentPath}/${file.name}`)).mtimeMs > builtAt) {
    throw new Error(`engines/rust/target/package is older than ${file.name}. Run \`pnpm run test:rust\` first.`);
  }
}

const typescript = await import(new URL('engines/typescript/src/index.ts', root));
const rust = await import(new URL('matrix_wasm.js', built));
const rustQuery = await import(new URL('query/matrix_wasm.js', built));
rust.initSync({ module: await readFile(new URL('matrix_wasm_bg.wasm', built)) });
rustQuery.initSync({ module: await readFile(new URL('query/matrix_wasm_bg.wasm', built)) });

/**
 * The differences RUST_ENGINE.md "TypeScript 엔진과 같은 공개 API" keeps, by where they show. Any other difference
 * is one to fix.
 */
const KEPT = {
  exports: ['default', 'initSync', 'Engine', 'Matrix', 'View'],
  objects: ['free()', '[Symbol.dispose]()'],
};

const contract = new URL('tests/contract/data/', root);
const parsed = async (name) => JSON.parse(await readFile(new URL(name, contract), 'utf8'));
const rules = {};
for (const name of (await readdir(new URL('rules/', contract))).sort()) rules[`rules/${name}`] = await parsed(`rules/${name}`);
const data = { taxonomy: await parsed('taxonomy.json'), sources: await parsed('sources.json'), rules };

/** Every object the tests make. RUST_ENGINE.md "만들고 없애기": the Rust ones need `free()`. */
const made = [];
const kept = (object) => (made.push(object), object);
after(() => {
  for (const object of made.reverse()) object.free?.();
});

/**
 * The methods and getters a caller sees on `object`, as `name()` or `get name`, without the `__` names wasm-bindgen
 * keeps for itself.
 */
const surface = (object) => {
  const names = new Set();
  for (let level = object; level && level !== Object.prototype; level = Object.getPrototypeOf(level)) {
    for (const key of Reflect.ownKeys(level)) {
      const name = typeof key === 'symbol' ? `[${key.description}]` : key;
      if (name === 'constructor' || name.startsWith('__')) continue;
      names.add(Object.getOwnPropertyDescriptor(level, key).get ? `get ${name}` : `${name}()`);
    }
  }
  return [...names].sort();
};

/** The names in `rust` that `typescript` lacks and the other way round, but for those kept on each side. */
const differences = (typescriptNames, rustNames, keptNames) => ({
  onlyTypeScript: typescriptNames.filter((name) => !rustNames.includes(name)),
  onlyRust: rustNames.filter((name) => !typescriptNames.includes(name) && !keptNames.includes(name)),
});

const none = { onlyTypeScript: [], onlyRust: [] };
const date = '2026-01-01';
const matrixOf = (engine) => kept(engine.createMatrix(data));

test('the main entries export the same names but for the differences kept', () => {
  assert.deepEqual(differences(Object.keys(typescript).sort(), Object.keys(rust).sort(), KEPT.exports), none);
});

test('the query-only entry exports the names of the main entry but createEngine and colors', () => {
  const main = Object.keys(rust).filter((name) => name !== 'createEngine' && name !== 'colors').sort();
  assert.deepEqual(Object.keys(rustQuery).sort(), main.filter((name) => name !== 'Engine'));
});

test('colors gives the same colours in both engines', () => {
  for (const theme of [undefined, 'dark', 'light']) assert.deepEqual(rust.colors(theme), typescript.colors(theme), String(theme));
});

test('a Matrix has the same methods and getters in both engines but for the differences kept', () => {
  const names = [typescript, rust].map((engine) => surface(matrixOf(engine)));
  assert.deepEqual(differences(...names, KEPT.objects), none);
});

test('a Matrix from the query-only entry has the same methods and getters but for the differences kept', () => {
  const names = [typescript, rustQuery].map((engine) => surface(matrixOf(engine)));
  assert.deepEqual(differences(...names, KEPT.objects), none);
});

test('a View has the same methods and getters in both engines but for the differences kept', () => {
  const names = [typescript, rust].map((engine) => surface(kept(engine.createView(matrixOf(engine)))));
  assert.deepEqual(differences(...names, KEPT.objects), none);
});

test('a View from the query-only entry lacks only cube', () => {
  const names = [typescript, rustQuery].map((engine) => surface(kept(engine.createView(matrixOf(engine)))));
  assert.deepEqual(differences(...names, KEPT.objects), { onlyTypeScript: ['cube()'], onlyRust: [] });
});

test('an Engine has the same methods and getters in both engines but for the differences kept', () => {
  const names = [typescript, rust].map((engine) => surface(kept(engine.createEngine(matrixOf(engine), { date }))));
  assert.deepEqual(differences(...names, KEPT.objects), none);
});

const both = [typescript, rust].map((engine) => {
  const matrix = matrixOf(engine);
  return { matrix, engine: kept(engine.createEngine(matrix, { date })) };
});

test('the state and the taxonomy have the same keys in both engines', () => {
  const [typescriptKeys, rustKeys] = both.map(({ matrix, engine }) => ({
    state: Object.keys(engine.state).sort(),
    taxonomy: Object.keys(matrix.taxonomy).sort(),
  }));
  assert.deepEqual(rustKeys, typescriptKeys);
});

test('the cube has the same keys in both engines', () => {
  const [typescriptKeys, rustKeys] = both.map(({ engine }) => Object.keys(engine.cube).sort());
  assert.deepEqual(differences(typescriptKeys, rustKeys, []), none);
});

test('the cube of an engine holds the view it shows, the same in both engines', () => {
  const engines = [typescript, rust].map((engine) => kept(engine.createEngine(matrixOf(engine), { date })));
  const { sliceable } = engines[0].cube;
  assert.ok(sliceable.product.length > 0 && sliceable.metric.length > 0, 'the contract data has a product and a metric to slice');
  const views = [
    { mode: 'slice', axis: 'product', id: sliceable.product[0] },
    { mode: 'front', axis: 'metric', id: sliceable.metric[0] },
    { mode: 'full' },
  ];
  for (const view of views) {
    for (const engine of engines) engine.setView(view);
    assert.deepEqual(engines.map((engine) => engine.cube.view), [view, view]);
  }
});

test('a cube without accounts holds the whole view in both engines', () => {
  const cubes = [typescript, rust].map((engine) => kept(engine.createView(matrixOf(engine))).cube({ date, accounts: [] }));
  assert.deepEqual(
    cubes.map((cube) => ({ cells: cube.cells.length, view: cube.view })),
    [{ cells: 0, view: { mode: 'full' } }, { cells: 0, view: { mode: 'full' } }],
  );
});
