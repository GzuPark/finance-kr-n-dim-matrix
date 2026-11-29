import { readFile } from 'node:fs/promises';

import type { CellQuery, CellResult } from '../../src/index.ts';

const CASES = new URL('../../../../tests/contract/cases.json', import.meta.url);

export type CellCase = {
  id: string;
  description: string;
  query: { type: 'cell' } & CellQuery;
  expected: CellResult;
};

type AnyCase = { query: { type: string } };

export async function readContractCellCases(): Promise<CellCase[]> {
  const file: { cases: AnyCase[] } = JSON.parse(await readFile(CASES, 'utf8'));
  return file.cases.filter((one): one is CellCase => one.query.type === 'cell');
}
