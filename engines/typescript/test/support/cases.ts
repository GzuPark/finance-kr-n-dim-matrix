import { readFile } from 'node:fs/promises';

import type { CellDisplay, CellQuery, CellResult, DiffQuery, DiffResult, DisplayQuery, DisplayTable, TableQuery } from '../../src/index.ts';

const CASES = new URL('../../../../tests/contract/cases.json', import.meta.url);

type Case<Type extends string, Query, Expected> = {
  id: string;
  description: string;
  query: { type: Type } & Query;
  expected: Expected;
};

export type CellCase = Case<'cell', CellQuery, CellResult>;
export type DiffCase = Case<'diff', DiffQuery, DiffResult>;
export type DisplayCase = Case<'display', DisplayQuery, CellDisplay>;
export type DisplayTableCase = Case<'display_table', TableQuery, DisplayTable>;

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

export async function readContractDisplayCases(): Promise<DisplayCase[]> {
  return (await readCases()).filter((one): one is DisplayCase => one.query.type === 'display');
}

export async function readContractDisplayTableCases(): Promise<DisplayTableCase[]> {
  return (await readCases()).filter((one): one is DisplayTableCase => one.query.type === 'display_table');
}
