import { readdir, readFile } from 'node:fs/promises';
import { relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export type SourceFile = { path: string; text: string };

const SRC = fileURLToPath(new URL('../../src/', import.meta.url));

export async function readSources(): Promise<SourceFile[]> {
  const entries = await readdir(SRC, { recursive: true, withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const files = entries.filter((entry) => entry.isFile() && entry.name.endsWith('.ts'));
  return Promise.all(
    files.map(async (entry) => {
      const absolute = `${entry.parentPath}${sep}${entry.name}`;
      return { path: relative(SRC, absolute).split(sep).join('/'), text: await readFile(absolute, 'utf8') };
    }),
  );
}
