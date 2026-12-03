import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

// Runs after `pnpm run test:rust`, which builds the Rust package. docs/benchmark/PARITY.md "공개 API".
const root = new URL('../../', import.meta.url);
const typescript = await import(new URL('engines/typescript/src/index.ts', root));
const built = new URL('engines/rust/target/package/', root);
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
  objects: ['free', 'Symbol(Symbol.dispose)'],
};

const contract = new URL('tests/contract/data/', root);
const parsed = async (name) => JSON.parse(await readFile(new URL(name, contract), 'utf8'));
const rules = {};
for (const name of (await readdir(new URL('rules/', contract))).sort()) rules[`rules/${name}`] = await parsed(`rules/${name}`);
const data = { taxonomy: await parsed('taxonomy.json'), sources: await parsed('sources.json'), rules };

/** The methods and getters a caller sees on `object`, without the `__` names wasm-bindgen keeps for itself. */
const surface = (object) => {
  const names = new Set();
  for (let level = object; level && level !== Object.prototype; level = Object.getPrototypeOf(level)) {
    for (const key of Reflect.ownKeys(level)) names.add(typeof key === 'symbol' ? key.toString() : key);
  }
  names.delete('constructor');
  return [...names].filter((name) => !name.startsWith('__')).sort();
};

/** The names in `rust` that `typescript` lacks and the other way round, but for `kept`. */
const differences = (typescriptNames, rustNames, kept) => ({
  onlyTypeScript: typescriptNames.filter((name) => !rustNames.includes(name)),
  onlyRust: rustNames.filter((name) => !typescriptNames.includes(name) && !kept.includes(name)),
});

const none = { onlyTypeScript: [], onlyRust: [] };
const date = '2026-01-01';

test('the main entries export the same names but for the differences kept', () => {
  assert.deepEqual(differences(Object.keys(typescript).sort(), Object.keys(rust).sort(), KEPT.exports), none);
});

test('the query-only entry exports the names of the main entry but createEngine', () => {
  const main = Object.keys(rust).filter((name) => name !== 'createEngine').sort();
  assert.deepEqual(Object.keys(rustQuery).sort(), main.filter((name) => name !== 'Engine'));
});

test('a Matrix has the same methods and getters in both engines but for the differences kept', () => {
  const names = [typescript, rust].map((engine) => surface(engine.createMatrix(data)));
  assert.deepEqual(differences(...names, KEPT.objects), none);
});

test('a View has the same methods and getters in both engines but for the differences kept', () => {
  const names = [typescript, rust].map((engine) => surface(engine.createView(engine.createMatrix(data))));
  assert.deepEqual(differences(...names, KEPT.objects), none);
});

test('an Engine has the same methods and getters in both engines but for the differences kept', () => {
  const names = [typescript, rust].map((engine) => surface(engine.createEngine(engine.createMatrix(data), { date })));
  assert.deepEqual(differences(...names, KEPT.objects), none);
});

const made = [typescript, rust].map((engine) => {
  const matrix = engine.createMatrix(data);
  return { matrix, engine: engine.createEngine(matrix, { date }) };
});

test('the state and the taxonomy have the same keys in both engines', () => {
  const [typescriptKeys, rustKeys] = made.map(({ matrix, engine }) => ({
    state: Object.keys(engine.state).sort(),
    taxonomy: Object.keys(matrix.taxonomy).sort(),
  }));
  assert.deepEqual(rustKeys, typescriptKeys);
});

test('the cube has the same keys in both engines', { todo: 'the Rust cube has no view, issue #237' }, () => {
  const [typescriptKeys, rustKeys] = made.map(({ engine }) => Object.keys(engine.cube).sort());
  assert.deepEqual(rustKeys, typescriptKeys);
});
