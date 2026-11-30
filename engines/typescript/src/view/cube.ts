import type { CellDisplay, CubeCell, CubeModel, CubeTone, DisplayKind } from './model.ts';

/** One cell of the grid, already reduced to what it shows. */
export type CubeSlot = {
  readonly account: string;
  readonly product?: string;
  readonly metric: string;
  readonly display: CellDisplay;
  /** No rule answered the cell. Its display is blank, as is the display of a cell with entries that show nothing. */
  readonly unknown: boolean;
};

export type CubeInput = {
  readonly accounts: readonly string[];
  readonly products: readonly string[];
  readonly combination: readonly CubeSlot[];
};

type Appearance = { readonly shape: 'block'; readonly tone: CubeTone } | { readonly shape: 'frame' };

/** What each kind of display becomes. A new kind has to be placed here before the code compiles. */
const LOOKS: Record<DisplayKind, Exclude<CubeTone, 'pending'> | 'frame'> = {
  rate: 'value',
  amount: 'value',
  duration: 'value',
  requirement: 'value',
  unlimited: 'value',
  no_enrollment_requirement: 'value',
  exempt: 'exempt',
  deferred: 'deferred',
  allowed: 'allowed',
  ineligible: 'frame',
  not_applicable: 'frame',
  blank: 'frame',
};

function look(display: CellDisplay): Appearance {
  const tone = LOOKS[display.kind];
  if (tone === 'frame') return { shape: 'frame' };
  return { shape: 'block', tone: 'pending' in display && display.pending ? 'pending' : tone };
}

export function layoutCube(input: CubeInput): CubeModel {
  const { accounts, products } = input;
  const answered = new Set(input.combination.filter((slot) => !slot.unknown).map((slot) => slot.metric));
  const ruled = input.combination.filter((slot) => answered.has(slot.metric));
  const metrics = [...new Set(ruled.map((slot) => slot.metric))];
  const across = (index: number, count: number) => index - (count - 1) / 2;
  const down = (index: number, count: number) => (count - 1) / 2 - index;
  const cells = ruled.map((slot): CubeCell => ({
    account: slot.account,
    ...(slot.product !== undefined && { product: slot.product }),
    metric: slot.metric,
    at: [
      across(accounts.indexOf(slot.account), accounts.length),
      down(products.indexOf(slot.product ?? ''), products.length),
      down(metrics.indexOf(slot.metric), metrics.length),
    ],
    ...look(slot.display),
  }));
  return { accounts: [...accounts], cells, labels: [] };
}
