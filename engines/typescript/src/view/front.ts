import type { CellDisplay, CubeAxisName, CubeCell, CubeFocus, CubeHeader, Point } from './model.ts';
import { coordinateKey } from './slice-table.ts';
import type { Coordinate } from './slice-table.ts';
import { numberFootnotes } from './table.ts';

type Facing = { readonly toward: Point; readonly up: Point };

/**
 * Where the viewer stands for the slice of each axis. Each stands where it reads accounts, products and metrics in
 * taxonomy order: the first metric is at the back of the cube, so the account slice is seen from the left, where the
 * back is at the viewer's left, and the product slice from above with the back at the top.
 */
export const FACING: Record<CubeAxisName, Facing> = {
  account: { toward: [-1, 0, 0], up: [0, 1, 0] },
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

/** The text of the slice's cells numbered as one table, in `reading` order. Cells that show nothing, and cells that are dimmed, get none. */
export function label(cells: readonly CubeCell[], displays: readonly CellDisplay[], reading: readonly Coordinate[]): CubeCell[] {
  const position = new Map(reading.map((at, order) => [coordinateKey(at), order]));
  const orderOf = (index: number) => position.get(coordinateKey(cells[index] as CubeCell))!;
  const shown = cells.flatMap((cell, index) => (cell.dimmed ? [] : [index])).sort((a, b) => orderOf(a) - orderOf(b));
  const table = numberFootnotes(shown.map((index) => displays[index] as CellDisplay));
  const labelOf = new Map(shown.map((index, order) => [index, table.cells[order]]));
  return cells.map((cell, index) => {
    const entry = labelOf.get(index);
    if (entry === undefined || entry.text === '') return cell;
    return { ...cell, label: { text: entry.text, ...(entry.kind !== 'blank' && entry.marks !== undefined && { marks: entry.marks }) } };
  });
}

/** The other two axes of a slice: the members that run down the viewer's left, and the members that run across the top. */
const LINES: Record<CubeAxisName, { readonly rows: CubeAxisName; readonly columns: CubeAxisName }> = {
  account: { rows: 'product', columns: 'metric' },
  product: { rows: 'metric', columns: 'account' },
  metric: { rows: 'product', columns: 'account' },
};

const COORDINATE: Record<CubeAxisName, 0 | 1 | 2> = { account: 0, product: 1, metric: 2 };

const negate = (vector: Point): Point => [-vector[0] || 0, -vector[1] || 0, -vector[2] || 0];

/** The names of the rows and columns of the slice, one unit outside its cells. `slice` is never empty. */
export function headersOn(axis: CubeAxisName, slice: readonly CubeCell[], names: Readonly<Record<CubeAxisName, ReadonlyMap<string, string>>>): CubeHeader[] {
  const { rows, columns } = LINES[axis];
  const facing = FACING[axis];
  /** Of the cells of `among` that name `own`, the members in order, each at its own coordinate and one unit past those cells toward `away`. */
  const along = (own: CubeAxisName, among: readonly CubeCell[], away: Point): CubeHeader[] => {
    const side = away.findIndex((part) => part !== 0);
    const firsts = new Map<string, CubeCell>();
    for (const cell of among) {
      const id = cell[own];
      if (id !== undefined && !firsts.has(id)) firsts.set(id, cell);
    }
    if (firsts.size === 0) return [];
    const outside = (reach(among.filter((cell) => cell[own] !== undefined).map((cell) => cell.at), away)[1] + 1) * (away[side] ?? 0);
    return [...firsts].map(([id, cell]) => ({
      axis: own,
      id,
      text: names[own].get(id) ?? id,
      at: cell.at.map((value, index) => (index === side ? outside : index === COORDINATE[own] ? value : (slice[0]?.at[index] ?? value))) as unknown as Point,
      away,
    }));
  };
  const left = cross(facing.toward, facing.up);
  // The plate of an account slice stands apart below the cube, so its columns are named below it. A plate cell that shows nothing leaves its name off.
  const onPlate = (cell: CubeCell) => axis === 'account' && cell.product === undefined;
  return [
    ...along(rows, slice, left),
    ...along(columns, slice.filter((cell) => !onPlate(cell)), facing.up),
    ...along(columns, slice.filter((cell) => onPlate(cell) && cell.label !== undefined), negate(facing.up)),
  ];
}
