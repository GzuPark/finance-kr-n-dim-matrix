import { parseSource } from './parse.ts';
import type { SourceFile } from './sources.ts';

export type DataPath = { file: string; literal: string };

const DATA_SEGMENT = /(^|\/)data\//;

export function findDataPaths(files: readonly SourceFile[]): DataPath[] {
  return files.flatMap((file) =>
    parseSource(file)
      .strings.filter((literal) => DATA_SEGMENT.test(literal))
      .map((literal) => ({ file: file.path, literal })),
  );
}
