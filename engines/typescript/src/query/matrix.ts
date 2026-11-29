import { parseCellQuery } from './arguments.ts';
import type { CellQuery } from './arguments.ts';
import { resolveCell, toCellResult } from './cell.ts';
import type { CellResult } from './cell.ts';
import { createDataset } from './dataset.ts';
import type { DatasetInput } from './dataset.ts';

/** Everything a caller can ask of one dataset. */
export type Matrix = {
  /** QUERY.md "칸 조회". */
  cell(query: CellQuery): CellResult;
};

export function createMatrix(input: DatasetInput): Matrix {
  const dataset = createDataset(input);
  const source = { rules: [...dataset.rules.values()], componentOrder: [...dataset.components.keys()] };
  return {
    cell: (query) => toCellResult(resolveCell(parseCellQuery(dataset, query), source)),
  };
}
