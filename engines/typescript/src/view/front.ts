import type { CellDisplay, CubeAxisName, CubeCell, CubeFocus, Point } from './model.ts';
import { numberFootnotes } from './table.ts';

type Facing = { readonly toward: Point; readonly up: Point };

/**
 * Where the viewer stands for the slice of each axis. A product slice is seen from above with the back of the cube at
 * the top, because that is the way that lets accounts run from left to right, as in the other two.
 */
export const FACING: Record<CubeAxisName, Facing> = {
  account: { toward: [1, 0, 0], up: [0, 1, 0] },
  product: { toward: [0, 1, 0], up: [0, 0, -1] },
  metric: { toward: [0, 0, 1], up: [0, 1, 0] },
};

const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Point, b: Point): Point => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The lowest and highest of `points` along `direction`. */
export function reach(points: readonly Point[], direction: Point): readonly [low: number, high: number] {
  const along = points.map((point) => dot(point, direction));
  return [Math.min(...along), Math.max(...along)];
}

/** The viewer's side that is toward the right, from where `facing` stands. */
export const rightOf = ({ toward, up }: Facing): Point => cross(up, toward);

const UNITS: readonly [Point, Point, Point] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

/** Where the viewer faces the slice. `slice` is never empty. */
export function focusOn(axis: CubeAxisName, slice: readonly CubeCell[]): CubeFocus {
  const facing = FACING[axis];
  const points = slice.map((cell) => cell.at);
  const extent = (direction: Point) => {
    const [low, high] = reach(points, direction);
    return high - low + 1;
  };
  const [x, y, z] = UNITS.map((unit) => {
    const [low, high] = reach(points, unit);
    return (low + high) / 2;
  }) as [number, number, number];
  return { center: [x, y, z], ...facing, width: extent(rightOf(facing)), height: extent(facing.up) };
}

/** The text of the slice's cells numbered as one table, in the order of `cells`. Cells that show nothing, and cells that are dimmed, get none. */
export function label(cells: readonly CubeCell[], displays: readonly CellDisplay[]): CubeCell[] {
  const shown = cells.flatMap((cell, index) => (cell.dimmed ? [] : [index]));
  const table = numberFootnotes(shown.map((index) => displays[index] as CellDisplay));
  const labelOf = new Map(shown.map((index, order) => [index, table.cells[order]]));
  return cells.map((cell, index) => {
    const entry = labelOf.get(index);
    if (entry === undefined || entry.text === '') return cell;
    return { ...cell, label: { text: entry.text, ...(entry.kind !== 'blank' && entry.marks !== undefined && { marks: entry.marks }) } };
  });
}
