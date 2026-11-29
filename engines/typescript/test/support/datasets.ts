import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import type { DatasetInput } from '../../src/index.ts';

const ROOT = new URL('../../../../', import.meta.url);

async function readJson(url: URL): Promise<unknown> {
  return JSON.parse(await readFile(url, 'utf8'));
}

export async function readDatasetInput(dir: string): Promise<DatasetInput> {
  const base = new URL(`${dir}/`, ROOT);
  const names = (await readdir(fileURLToPath(new URL('rules/', base)))).filter((name) => name.endsWith('.json'));
  const rules: Record<string, unknown> = {};
  for (const name of names) rules[name] = await readJson(new URL(`rules/${name}`, base));
  return {
    taxonomy: await readJson(new URL('taxonomy.json', base)),
    sources: await readJson(new URL('sources.json', base)),
    rules,
  };
}

export const readContractInput = () => readDatasetInput('tests/contract/data');
export const readRealInput = () => readDatasetInput('data');
