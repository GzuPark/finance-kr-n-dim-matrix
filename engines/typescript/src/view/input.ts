import type { CellResult } from '../query/index.ts';
import type { CellDisplay, CubeAxisName } from './model.ts';

/** One cell of the grid, already reduced to what it shows. */
export type CubeSlot = {
  readonly account: string;
  readonly product?: string;
  readonly metric: string;
  readonly display: CellDisplay;
  /** A rule of the cell's metric answers some cell of the grid. See `ruledMetrics`. */
  readonly ruled: boolean;
};

export type CubeInput = {
  /** The ids of the accounts in the cube, in grid order. */
  readonly accounts: readonly string[];
  /** The ids of all products of the taxonomy. */
  readonly products: readonly string[];
  readonly combination: readonly CubeSlot[];
  /** The account-scope metrics, which sit on a plate below the cube. */
  readonly plate: readonly CubeSlot[];
  /** The taxonomy names, for the headers of a slice. */
  readonly names: Readonly<Record<CubeAxisName, ReadonlyMap<string, string>>>;
};

type GridCell = { readonly account: string; readonly product?: string; readonly metric: string; readonly result: CellResult };

/**
 * The metrics some rule of their own answers in the cells. A `resolved` cell counts. An `ineligible` cell counts only
 * when `hasOwnRule` says a rule of its metric applies there: the query gives every metric of an untradable combination
 * `ineligible`, so the status alone does not tell an inherited answer from a shadowed rule. `hasOwnRule` is asked only
 * for metrics no `resolved` cell keeps.
 */
export function ruledMetrics(cells: readonly GridCell[], hasOwnRule: (cell: GridCell) => boolean): ReadonlySet<string> {
  const ruled = new Set(cells.filter((cell) => cell.result.status === 'resolved').map((cell) => cell.metric));
  for (const cell of cells) {
    if (!ruled.has(cell.metric) && cell.result.status === 'ineligible' && hasOwnRule(cell)) ruled.add(cell.metric);
  }
  return ruled;
}

/** The slots of the metrics that some rule of their own answers, and those metrics in the order they first appear. */
export function keepRuled<Slot extends Pick<CubeSlot, 'metric' | 'ruled'>>(slots: readonly Slot[]): { readonly kept: readonly Slot[]; readonly metrics: readonly string[] } {
  const answered = new Set(slots.filter((slot) => slot.ruled).map((slot) => slot.metric));
  const kept = slots.filter((slot) => answered.has(slot.metric));
  return { kept, metrics: [...new Set(kept.map((slot) => slot.metric))] };
}
