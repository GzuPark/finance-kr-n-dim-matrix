import { readFile, readdir } from 'node:fs/promises';
import { initSync } from '@gzupark/matrix-engine-rust/query';

initSync({ module: await readFile(new URL(import.meta.resolve('@gzupark/matrix-engine-rust/query/matrix_wasm_bg.wasm'))) });

const root = new URL('../../../', import.meta.url);

/** The data files under `dir` of the repository, parsed, as `createMatrix` takes them. */
export async function dataset(dir) {
  const base = new URL(`${dir}/`, root);
  const text = async (name) => JSON.parse(await readFile(new URL(name, base), 'utf8'));
  const names = (await readdir(new URL('rules/', base))).filter((name) => name.endsWith('.json')).sort();
  const rules = {};
  for (const name of names) rules[`rules/${name}`] = await text(`rules/${name}`);
  return { taxonomy: await text('taxonomy.json'), sources: await text('sources.json'), rules };
}

/** The contract cases of `type`. */
export async function contractCases(type) {
  const file = JSON.parse(await readFile(new URL('tests/contract/cases.json', root), 'utf8'));
  return file.cases.filter((one) => one.query.type === type);
}
