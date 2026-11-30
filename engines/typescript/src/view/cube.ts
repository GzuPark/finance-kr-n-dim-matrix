import type { CellDisplay, CubeCell, CubeLabel, CubeModel, CubeTone, DisplayKind, Point } from './model.ts';

/** One cell of the grid, already reduced to what it shows. */
export type CubeSlot = {
  readonly account: string;
  readonly product?: string;
  readonly metric: string;
  readonly display: CellDisplay;
  /** No rule answered the cell. Its display is blank, as is the display of a cell with entries that show nothing. */
  readonly unknown: boolean;
};

export type Named = { readonly id: string; readonly name: string };

export type CubeInput = {
  /** The accounts in the cube, in grid order. */
  readonly accounts: readonly Named[];
  /** All products of the taxonomy. */
  readonly products: readonly Named[];
  /** All metrics of the taxonomy. */
  readonly metrics: readonly Named[];
  readonly combination: readonly CubeSlot[];
  /** The account-scope metrics, which sit on a plate below the cube. */
  readonly plate: readonly CubeSlot[];
};

type Appearance = { readonly shape: 'block'; readonly tone: CubeTone } | { readonly shape: 'empty' };

/** What each kind of display becomes. A new kind has to be placed here before the code compiles. */
const LOOKS: Record<DisplayKind, Exclude<CubeTone, 'pending'> | 'empty'> = {
  rate: 'value',
  amount: 'value',
  duration: 'value',
  requirement: 'value',
  unlimited: 'value',
  no_enrollment_requirement: 'value',
  exempt: 'exempt',
  deferred: 'deferred',
  allowed: 'allowed',
  ineligible: 'empty',
  not_applicable: 'empty',
  blank: 'empty',
};

function look(display: CellDisplay): Appearance {
  const tone = LOOKS[display.kind];
  if (tone === 'empty') return { shape: 'empty' };
  return { shape: 'block', tone: 'pending' in display && display.pending ? 'pending' : tone };
}

const across = (index: number, count: number) => index - (count - 1) / 2;
const down = (index: number, count: number) => (count - 1) / 2 - index;

/** The slots of the metrics that some rule answers, and those metrics in the order they first appear. */
function keepRuled(slots: readonly CubeSlot[]): { readonly kept: readonly CubeSlot[]; readonly metrics: readonly string[] } {
  const answered = new Set(slots.filter((slot) => !slot.unknown).map((slot) => slot.metric));
  const kept = slots.filter((slot) => answered.has(slot.metric));
  return { kept, metrics: [...new Set(kept.map((slot) => slot.metric))] };
}

export function layoutCube(input: CubeInput): CubeModel {
  const accounts = input.accounts.map(({ id }) => id);
  const products = input.products.map(({ id }) => id);
  const combination = keepRuled(input.combination);
  const plate = keepRuled(input.plate);
  const n = accounts.length;
  const m = products.length;
  const p = combination.metrics.length;
  const plateY = -(m - 1) / 2 - 2;
  const cell = (slot: CubeSlot, y: number, z: number): CubeCell => ({
    account: slot.account,
    ...(slot.product !== undefined && { product: slot.product }),
    metric: slot.metric,
    at: [across(accounts.indexOf(slot.account), n), y, z],
    ...look(slot.display),
  });
  const cells = [
    ...combination.kept.map((slot) => cell(slot, down(products.indexOf(slot.product ?? ''), m), down(combination.metrics.indexOf(slot.metric), p))),
    ...plate.kept.map((slot) => cell(slot, plateY, down(plate.metrics.indexOf(slot.metric), plate.metrics.length))),
  ];
  if (n === 0) return { accounts: [], cells: [], labels: [] };

  const nameOf = (named: readonly Named[], id: string) => named.find((item) => item.id === id)?.name ?? id;
  const label = (axis: CubeLabel['axis'], id: string, text: string, at: Point, away: Point): CubeLabel => ({ axis, id, text, at, away });
  const front = (p - 1) / 2;
  const right = (n - 1) / 2 + 1;
  const labels = [
    ...input.accounts.map(({ id, name }, i) => label('account', id, name, [across(i, n), (m - 1) / 2 + 1, -front], [0, 1, 0])),
    ...(p === 0 ? [] : input.products.map(({ id, name }, j) => label('product', id, name, [-right, down(j, m), front], [-1, 0, 0]))),
    ...combination.metrics.map((id, k) => label('metric', id, nameOf(input.metrics, id), [-right, (m - 1) / 2 + 1, down(k, p)], [-1, 0, 0])),
    ...plate.metrics.map((id, k) => label('metric', id, nameOf(input.metrics, id), [right, plateY, down(k, plate.metrics.length)], [1, 0, 0])),
  ];
  return { accounts, cells, labels };
}
