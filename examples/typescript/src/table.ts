import type { CellRef, CubeAxisName, CubeView, Slice } from 'matrix-engine-typescript';

export const AXIS_NAME: Record<CubeAxisName, string> = { account: '계좌', product: '상품', metric: '항목' };

export type TableCell = {
  readonly text: string;
  /** The footnote numbers, joined with commas. Empty when the cell has none. */
  readonly marks: string;
  /** The cell to select when this one is picked. */
  readonly ref: CellRef;
};

/** One table of a slice, laid out as the page shows it. */
export type TableView = {
  /** The row axis and the column axis, as `행 \ 열`. */
  readonly corner: string;
  readonly columns: readonly string[];
  readonly rows: readonly { readonly name: string; readonly cells: readonly TableCell[] }[];
};

export type TablePart = 'combination' | 'account';

/** The `part` table of `slice`, with rows and columns swapped when `transposed`. Undefined when the slice has none. */
export function tableView(slice: Slice, part: TablePart, transposed: boolean): TableView | undefined {
  const table = slice[part];
  if (table === undefined) return undefined;
  const cellAt = (row: number, column: number): TableCell => {
    const cell = table.cells[row]?.[column];
    const at: Partial<Record<CubeAxisName, string>> = { [slice.axis]: slice.id, [table.rowAxis]: table.rows[row]?.id, [table.columnAxis]: table.columns[column]?.id };
    const ref = { account: at.account ?? '', ...(part === 'combination' && at.product !== undefined && { product: at.product }), metric: at.metric ?? '' };
    return { text: cell?.text ?? '', marks: cell?.kind !== 'blank' && cell?.marks !== undefined ? cell.marks.join(',') : '', ref };
  };
  const [rows, columns] = transposed ? [table.columns, table.rows] : [table.rows, table.columns];
  const [rowAxis, columnAxis] = transposed ? [table.columnAxis, table.rowAxis] : [table.rowAxis, table.columnAxis];
  return {
    corner: `${AXIS_NAME[rowAxis]} \\ ${AXIS_NAME[columnAxis]}`,
    columns: columns.map(({ name }) => name),
    rows: rows.map(({ name }, row) => ({ name, cells: columns.map((_, column) => (transposed ? cellAt(column, row) : cellAt(row, column))) })),
  };
}

export type Position = { readonly row: number; readonly column: number };

const clamp = (value: number, size: number) => Math.min(Math.max(value, 0), size - 1);

/** Where a key moves the focus in a table of `size`. Undefined for a key that does not move it. */
export function moveFocus({ row, column }: Position, key: string, size: { readonly rows: number; readonly columns: number }): Position | undefined {
  const to = (r: number, c: number) => ({ row: clamp(r, size.rows), column: clamp(c, size.columns) });
  switch (key) {
    case 'ArrowRight':
      return to(row, column + 1);
    case 'ArrowLeft':
      return to(row, column - 1);
    case 'ArrowDown':
      return to(row + 1, column);
    case 'ArrowUp':
      return to(row - 1, column);
    case 'Home':
      return to(row, 0);
    case 'End':
      return to(row, size.columns - 1);
    default:
      return undefined;
  }
}

/** The cell of a table of `size` that Tab reaches: the remembered one moved inside the table, or the first. */
export function tabStop(at: Position | undefined, size: { readonly rows: number; readonly columns: number }): Position {
  return at === undefined ? { row: 0, column: 0 } : { row: clamp(at.row, size.rows), column: clamp(at.column, size.columns) };
}

/** The view a page without 3D asks for instead of `view`: the first account's slice in place of the whole cube, which has no table. Undefined when `view` can stay. */
export function tableOnlyView(view: CubeView, sliceable: Readonly<Record<CubeAxisName, readonly string[]>>): CubeView | undefined {
  const first = sliceable.account[0];
  return view.mode === 'full' && first !== undefined ? { mode: 'slice', axis: 'account', id: first } : undefined;
}
