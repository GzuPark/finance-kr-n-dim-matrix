import type { CellDisplay, CubeAxisName, Slice, SliceMember, SliceTable } from './model.ts';
import { notInCube } from './slice.ts';
import { numberFootnotes } from './table.ts';

/** Which members the cube has: every account put in, every product, and the metrics some rule answers. */
export type Shape = {
  readonly accounts: readonly string[];
  readonly products: readonly string[];
  readonly combination: readonly string[];
  readonly plate: readonly string[];
};

/** The grid position of a cell. */
export type Coordinate = { readonly account: string; readonly product?: string; readonly metric: string };

/** The same cell has the same key whichever table or cube places it. */
export const coordinateKey = ({ account, product, metric }: Coordinate): string => JSON.stringify([account, product ?? null, metric]);

type TablePlan = {
  readonly part: 'combination' | 'account';
  readonly rowAxis: CubeAxisName;
  readonly columnAxis: CubeAxisName;
  readonly rows: readonly string[];
  readonly columns: readonly string[];
  readonly at: (row: string, column: string) => Coordinate;
};

export type SlicePlan = { readonly axis: CubeAxisName; readonly id: string; readonly tables: readonly TablePlan[] };

const table = (plan: TablePlan): TablePlan[] => (plan.rows.length > 0 && plan.columns.length > 0 ? [plan] : []);

/** For each axis, the tables of its slice. A slice of a member the cube lacks has none. */
const PLANS: Record<CubeAxisName, (id: string, shape: Shape) => TablePlan[]> = {
  account: (id, shape) =>
    shape.accounts.includes(id)
      ? [
          ...table({ part: 'combination', rowAxis: 'product', columnAxis: 'metric', rows: shape.products, columns: shape.combination, at: (product, metric) => ({ account: id, product, metric }) }),
          ...table({ part: 'account', rowAxis: 'account', columnAxis: 'metric', rows: [id], columns: shape.plate, at: (account, metric) => ({ account, metric }) }),
        ]
      : [],
  product: (id, shape) =>
    shape.products.includes(id)
      ? table({ part: 'combination', rowAxis: 'metric', columnAxis: 'account', rows: shape.combination, columns: shape.accounts, at: (metric, account) => ({ account, product: id, metric }) })
      : [],
  metric: (id, shape) => {
    if (shape.combination.includes(id)) {
      return table({ part: 'combination', rowAxis: 'product', columnAxis: 'account', rows: shape.products, columns: shape.accounts, at: (product, account) => ({ account, product, metric: id }) });
    }
    return shape.plate.includes(id) ? table({ part: 'account', rowAxis: 'metric', columnAxis: 'account', rows: [id], columns: shape.accounts, at: (metric, account) => ({ account, metric }) }) : [];
  },
};

/** The ids of each axis that have a slice, in the order the shape lists them. */
export function sliceableIn(shape: Shape): Record<CubeAxisName, string[]> {
  const has = (axis: CubeAxisName) => (id: string) => PLANS[axis](id, shape).length > 0;
  return {
    account: shape.accounts.filter(has('account')),
    product: shape.products.filter(has('product')),
    metric: [...shape.combination, ...shape.plate].filter(has('metric')),
  };
}

/** The tables of the slice, always with accounts across when the slice has them, as the front view stands. Throws `QueryError` when the cube has no such slice. */
export function planSlice(axis: CubeAxisName, id: string, shape: Shape): SlicePlan {
  const tables = PLANS[axis](id, shape);
  if (tables.length === 0) throw notInCube({ mode: 'slice', axis, id });
  return { axis, id, tables };
}

/** The coordinates of the plan's cells in reading order: each table in turn, row by row. This is the order footnotes are numbered in. */
export function readingOrder(plan: SlicePlan): Coordinate[] {
  return plan.tables.flatMap((one) => one.rows.flatMap((row) => one.columns.map((column) => one.at(row, column))));
}

/** Reads each cell of the plan once, numbers the footnotes as one table, and names the rows and columns. With `changed` every table says which of its cells changed. */
export function fillSlice(
  plan: SlicePlan,
  display: (at: Coordinate) => CellDisplay,
  names: Readonly<Record<CubeAxisName, ReadonlyMap<string, string>>>,
  changed?: (at: Coordinate) => boolean,
): Slice {
  const grids = plan.tables.map((one) => one.rows.map((row) => one.columns.map((column) => display(one.at(row, column)))));
  const numbered = numberFootnotes(grids.flat(2));
  let next = 0;
  const member = (axis: CubeAxisName) => (id: string): SliceMember => ({ id, name: names[axis].get(id) ?? id });
  const tables = plan.tables.map((one, index): [TablePlan['part'], SliceTable] => [
    one.part,
    {
      rowAxis: one.rowAxis,
      columnAxis: one.columnAxis,
      rows: one.rows.map(member(one.rowAxis)),
      columns: one.columns.map(member(one.columnAxis)),
      cells: (grids[index] ?? []).map((row) => row.map(() => numbered.cells[next++]!)),
      ...(changed && { changed: one.rows.map((row) => one.columns.map((column) => changed(one.at(row, column)))) }),
    },
  ]);
  return { axis: plan.axis, id: plan.id, ...Object.fromEntries(tables), footnotes: numbered.footnotes };
}
