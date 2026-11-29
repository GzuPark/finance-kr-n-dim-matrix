import { readFile } from 'node:fs/promises';

import type { CellQuery, CellResult, DiffQuery, DiffResult } from '../../src/index.ts';

const CASES = new URL('../../../../tests/contract/cases.json', import.meta.url);

type Case<Type extends string, Query, Expected> = {
  id: string;
  description: string;
  query: { type: Type } & Query;
  expected: Expected;
};

export type CellCase = Case<'cell', CellQuery, CellResult>;
export type DiffCase = Case<'diff', DiffQuery, DiffResult>;

type AnyCase = { query: { type: string } };

async function readCases(): Promise<AnyCase[]> {
  const file: { cases: AnyCase[] } = JSON.parse(await readFile(CASES, 'utf8'));
  return file.cases;
}

export async function readContractCellCases(): Promise<CellCase[]> {
  return (await readCases()).filter((one): one is CellCase => one.query.type === 'cell');
}

export async function readContractDiffCases(): Promise<DiffCase[]> {
  return (await readCases()).filter((one): one is DiffCase => one.query.type === 'diff');
}
