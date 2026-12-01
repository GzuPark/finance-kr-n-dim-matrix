import type { CellRef, CubeCell } from './model.ts';

/** Reads a selection from a caller who may ignore the types. Anything that is not a cell's coordinates is no selection. */
export function readCellRef(raw: unknown): CellRef | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const { account, product, metric } = raw as Record<string, unknown>;
  if (typeof account !== 'string' || typeof metric !== 'string' || (product !== undefined && typeof product !== 'string')) return undefined;
  return { account, ...(product !== undefined && { product }), metric };
}

/** The cells with `selected` true on the one undimmed cell that `selection` names. */
export function markSelected(cells: readonly CubeCell[], selection: unknown): CubeCell[] {
  const ref = readCellRef(selection);
  return cells.map((cell) => ({
    ...cell,
    selected: ref !== undefined && !cell.dimmed && cell.account === ref.account && cell.product === ref.product && cell.metric === ref.metric,
  }));
}
