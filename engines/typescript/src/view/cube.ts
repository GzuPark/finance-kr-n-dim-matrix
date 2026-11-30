import type { AxisEdge, CellDisplay, CubeAxis, CubeCell, CubeModel, CubeTone, DisplayKind, Point } from './model.ts';
import { AXIS_TITLES } from './vocabulary.ts';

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
  if (n === 0) return { accounts: [], cells: [], axes: [] };

  const q = plate.metrics.length;
  const front = (p - 1) / 2;
  const back = -front;
  const right = (n - 1) / 2 + 1;
  const left = -right;
  const top = (m - 1) / 2;
  const bottom = -top;
  const [up, toLeft, toRight]: readonly [Point, Point, Point] = [[0, 1, 0], [-1, 0, 0], [1, 0, 0]];
  /** An arrow along `axis` from the first row to the last, half a unit past each, at the other two coordinates of `at`. */
  const edge = (axis: 0 | 1 | 2, count: number, direction: 1 | -1, at: Point, away: Point): AxisEdge => {
    const end = (sign: 1 | -1): Point => at.map((value, i) => (i === axis ? (sign * direction * count) / 2 : value)) as unknown as Point;
    return { from: end(-1), to: end(1), away };
  };
  const axes: CubeAxis[] = [];
  if (p > 0 || q > 0) {
    /** Over the cube's back and front rows, or over the plate's when the cube has no rows. */
    const [lid, rows] = p > 0 ? [top + 1, front] : [plateY + 1, (q - 1) / 2];
    axes.push({ axis: 'account', plate: false, text: AXIS_TITLES.account, edges: [edge(0, n, 1, [0, lid, -rows], up), edge(0, n, 1, [0, lid, rows], up)] });
  }
  if (p > 0) {
    axes.push({
      axis: 'product',
      plate: false,
      text: AXIS_TITLES.product,
      edges: [
        edge(1, m, -1, [left, 0, front], toLeft),
        edge(1, m, -1, [right, 0, front], toRight),
        edge(1, m, -1, [left, 0, back], toLeft),
        edge(1, m, -1, [right, 0, back], toRight),
      ],
    });
    axes.push({
      axis: 'metric',
      plate: false,
      text: AXIS_TITLES.metric,
      edges: [edge(2, p, -1, [left, top + 1, 0], toLeft), edge(2, p, -1, [right, bottom, 0], toRight), edge(2, p, -1, [right, top + 1, 0], toRight), edge(2, p, -1, [left, bottom, 0], toLeft)],
    });
  }
  if (q > 0) {
    axes.push({ axis: 'metric', plate: true, text: AXIS_TITLES.plateMetric, edges: [edge(2, q, -1, [right, plateY, 0], toRight), edge(2, q, -1, [left, plateY, 0], toLeft)] });
  }
  return { accounts, cells, axes };
}
