import { readFile } from 'node:fs/promises';

const ROOT = new URL('../../../../', import.meta.url);

export async function readSchema(name: string): Promise<unknown> {
  return JSON.parse(await readFile(new URL(`schemas/${name}.schema.json`, ROOT), 'utf8'));
}
