import type { SourceFile } from './sources.ts';

export type DataPath = { file: string; literal: string };

const LITERAL_WITH_DATA_PATH = /(['"`])(?:(?!\1).)*\bdata\/(?:(?!\1).)*\1/g;

export function findDataPaths(files: readonly SourceFile[]): DataPath[] {
  return files.flatMap((file) =>
    [...file.text.matchAll(LITERAL_WITH_DATA_PATH)].map((match) => ({ file: file.path, literal: match[0] })),
  );
}
