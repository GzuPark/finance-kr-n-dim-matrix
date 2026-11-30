import type { CellDisplay, CubeAxisName } from './model.ts';

/** One cell of the grid, already reduced to what it shows. */
export type CubeSlot = {
  readonly account: string;
  readonly product?: string;
  readonly metric: string;
  readonly display: CellDisplay;
  /** No rule answered the cell. Its display is blank, as is the display of a cell with entries that show nothing. */
  readonly unknown: boolean;
  /** The cell changed between the comparison date and the date. */
  readonly changed: boolean;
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
 * The slots of the metrics that some rule answers or a change shows, and those metrics in the order they first appear.
 * A rule that existed at the comparison date and is gone now leaves unknown cells that are changed, and the metric stays.
 */
export function keepRuled<Slot extends Pick<CubeSlot, 'metric' | 'unknown' | 'changed'>>(slots: readonly Slot[]): { readonly kept: readonly Slot[]; readonly metrics: readonly string[] } {
  const answered = new Set(slots.filter((slot) => !slot.unknown || slot.changed).map((slot) => slot.metric));
  const kept = slots.filter((slot) => answered.has(slot.metric));
  return { kept, metrics: [...new Set(kept.map((slot) => slot.metric))] };
}
