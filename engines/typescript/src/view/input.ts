import type { CellResult } from '../query/index.ts';
import type { CellDisplay, CubeAxisName } from './model.ts';

/** One cell of the grid, already reduced to what it shows. */
export type CubeSlot = {
  readonly account: string;
  readonly product?: string;
  readonly metric: string;
  readonly display: CellDisplay;
  /** A rule of the cell's own metric answered it. */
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

/**
 * Whether a rule of the cell's own metric answered it. An `ineligible` result does not count: the query gives it only to
 * the other metrics of an untradable combination, while the eligibility metric's own answer comes back `resolved`.
 */
export const isRuled = (result: CellResult): boolean => result.status === 'resolved';

/** The slots of the metrics that some rule of their own answers, and those metrics in the order they first appear. */
export function keepRuled<Slot extends Pick<CubeSlot, 'metric' | 'ruled'>>(slots: readonly Slot[]): { readonly kept: readonly Slot[]; readonly metrics: readonly string[] } {
  const answered = new Set(slots.filter((slot) => slot.ruled).map((slot) => slot.metric));
  const kept = slots.filter((slot) => answered.has(slot.metric));
  return { kept, metrics: [...new Set(kept.map((slot) => slot.metric))] };
}
