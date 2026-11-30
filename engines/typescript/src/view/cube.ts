import type { CellDisplay, CubeCell, CubeLabel, CubeLabelRun, CubeModel, CubeTone, DisplayKind, LabelPlace, Point } from './model.ts';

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
  const label = (id: string, text: string, places: CubeLabel['places']): CubeLabel => ({ id, text, places });
  const front = (p - 1) / 2;
  const back = -front;
  const right = (n - 1) / 2 + 1;
  const left = -right;
  const top = (m - 1) / 2;
  const bottom = -top;
  const [up, toLeft, toRight]: readonly [Point, Point, Point] = [[0, 1, 0], [-1, 0, 0], [1, 0, 0]];
  const place = (at: Point, away: Point): LabelPlace => ({ at, away });
  const runs: CubeLabelRun[] = [
    {
      axis: 'account',
      labels: input.accounts.map(({ id, name }, i) => {
        const x = across(i, n);
        return label(id, name, [place([x, top + 1, back], up), place([x, top + 1, front], up)]);
      }),
    },
    {
      axis: 'product',
      labels:
        p === 0
          ? []
          : input.products.map(({ id, name }, j) => {
              const y = down(j, m);
              return label(id, name, [place([left, y, front], toLeft), place([right, y, front], toRight), place([left, y, back], toLeft), place([right, y, back], toRight)]);
            }),
    },
    {
      axis: 'metric',
      labels: combination.metrics.map((id, k) => {
        const z = down(k, p);
        return label(id, nameOf(input.metrics, id), [
          place([left, top + 1, z], toLeft),
          place([right, bottom, z], toRight),
          place([right, top + 1, z], toRight),
          place([left, bottom, z], toLeft),
        ]);
      }),
    },
    {
      axis: 'metric',
      labels: plate.metrics.map((id, k) => {
        const z = down(k, plate.metrics.length);
        return label(id, nameOf(input.metrics, id), [place([right, plateY, z], toRight), place([left, plateY, z], toLeft)]);
      }),
    },
  ];
  return { accounts, cells, labels: runs.filter((run) => run.labels.length > 0) };
}
