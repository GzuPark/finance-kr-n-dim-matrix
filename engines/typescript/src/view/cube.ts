import { fullView } from './cube-view.ts';
import { keepRuled } from './input.ts';
import { focusOn, headersOn, label } from './front.ts';
import { notInCube, pullOut, withSlice } from './slice.ts';
import { planSlice, readingOrder, sliceableIn } from './slice-table.ts';
import type { CubeInput, CubeSlot } from './input.ts';
import type { AxisEdge, CellDisplay, CubeAxis, CubeCell, CubeModel, CubeTone, CubeView, DisplayKind, Point } from './model.ts';
import { AXIS_TITLES } from './vocabulary.ts';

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

/** How far an axis line lies from the centre of the outermost block, in each direction it is offset in. */
const AXIS_DISTANCE = 0.7;

const across = (index: number, count: number) => index - (count - 1) / 2;
const down = (index: number, count: number) => (count - 1) / 2 - index;

/** How far below the lowest product row the account-scope metrics sit: next to it, with a sliver between so the two parts read as separate. */
const PLATE_DROP = 1.25;

export function layoutCube(input: CubeInput, view: CubeView): CubeModel {
  const { accounts, products } = input;
  const combination = keepRuled(input.combination);
  const plate = keepRuled(input.plate);
  const n = accounts.length;
  const m = products.length;
  const p = combination.metrics.length;
  const plateY = -(m - 1) / 2 - PLATE_DROP;
  const cell = (slot: CubeSlot, y: number, z: number): CubeCell => ({
    account: slot.account,
    ...(slot.product !== undefined && { product: slot.product }),
    metric: slot.metric,
    at: [across(accounts.indexOf(slot.account), n), y, z],
    dimmed: false,
    selected: false,
    ...look(slot.display),
  });
  const shape = { accounts, products, combination: combination.metrics, plate: plate.metrics };
  const sliceable = sliceableIn(shape);
  if (n === 0) {
    if (view.mode !== 'full') throw notInCube(view);
    return { accounts: [], cells: [], axes: [], view: fullView(), sliceable, headers: [] };
  }
  const plateSlots = plate.kept.filter((slot) => withSlice(view, slot));
  const slots = [...combination.kept, ...plateSlots];
  const grid = combination.kept.map((slot) => cell(slot, down(products.indexOf(slot.product ?? ''), m), across(combination.metrics.indexOf(slot.metric), p)));
  const placed = [...grid, ...plateSlots.map((slot) => cell(slot, plateY, across(plate.metrics.indexOf(slot.metric), plate.metrics.length)))];
  const q = plate.metrics.length;
  const pulled = view.mode === 'full' ? placed : pullOut(placed, view, { right: (n - 1) / 2, top: (m - 1) / 2, front: (p - 1) / 2, plateFront: (q - 1) / 2 });
  const cells =
    view.mode === 'front'
      ? label(pulled, slots.map((slot) => slot.display), readingOrder(planSlice(view.axis, view.id, shape)))
      : pulled;
  const sliced = cells.filter((cell) => !cell.dimmed);
  const focus = view.mode === 'front' ? focusOn(view.axis, sliced) : undefined;
  const headers = view.mode === 'front' ? headersOn(view.axis, sliced, input.names) : [];
  /** The lines follow the blocks, not the grid: the outer cells are often empty, and a line at their edge would float away from what is drawn. */
  const blocks = grid.filter((cell) => cell.shape === 'block');
  const reach = (axis: 0 | 1 | 2, count: number): readonly [number, number] => {
    const centres = blocks.map((cell) => cell.at[axis]);
    return centres.length === 0 ? [-(count - 1) / 2, (count - 1) / 2] : [Math.min(...centres), Math.max(...centres)];
  };
  const [lengthX, lengthY, lengthZ] = [reach(0, n), reach(1, m), reach(2, p)];
  const [[left, right], [bottom, top], [back, front]] = [lengthX, lengthY, lengthZ];
  const [up, toLeft, toRight]: readonly [Point, Point, Point] = [[0, 1, 0], [-1, 0, 0], [1, 0, 0]];
  /** A line along `axis` from the first block's row to the last, half a unit past each, at the other two coordinates of `at`. */
  const edge = (axis: 0 | 1 | 2, [low, high]: readonly [number, number], direction: 1 | -1, at: Point, away: Point): AxisEdge => {
    const end = (value: number): Point => at.map((other, i) => (i === axis ? value : other)) as unknown as Point;
    return direction === 1 ? { from: end(low - 0.5), to: end(high + 0.5), away } : { from: end(high + 0.5), to: end(low - 0.5), away };
  };
  const [outLeft, outRight, outTop] = [left - AXIS_DISTANCE, right + AXIS_DISTANCE, top + AXIS_DISTANCE];
  const axes: CubeAxis[] = [];
  if (p > 0) {
    axes.push({ axis: 'account', text: AXIS_TITLES.account, edges: [edge(0, lengthX, 1, [0, outTop, back], up), edge(0, lengthX, 1, [0, outTop, front], up)] });
    axes.push({
      axis: 'product',
      text: AXIS_TITLES.product,
      edges: [
        edge(1, lengthY, -1, [outLeft, 0, front], toLeft),
        edge(1, lengthY, -1, [outRight, 0, front], toRight),
        edge(1, lengthY, -1, [outLeft, 0, back], toLeft),
        edge(1, lengthY, -1, [outRight, 0, back], toRight),
      ],
    });
    axes.push({
      axis: 'metric',
      text: AXIS_TITLES.metric,
      edges: [
        edge(2, lengthZ, 1, [outLeft, outTop, 0], toLeft),
        edge(2, lengthZ, 1, [outRight, bottom, 0], toRight),
        edge(2, lengthZ, 1, [outRight, outTop, 0], toRight),
        edge(2, lengthZ, 1, [outLeft, bottom, 0], toLeft),
      ],
    });
  }
  return { accounts: [...accounts], cells, axes: view.mode === 'front' ? [] : axes, view, sliceable, ...(focus && { focus }), headers };
}
