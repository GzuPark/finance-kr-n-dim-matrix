import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createView } from '../src/index.ts';
import type { CubeCell, CubeHeader, CubeModel, Point, Slice, SliceTable } from '../src/index.ts';
import { DATE, fakeSource, RATE } from './support/cube-source.ts';
import type { Axes } from './support/cube-source.ts';

type CubeAxisName = 'account' | 'product' | 'metric';

const AXES: Axes = { accounts: ['a', 'b', 'c'], products: ['p', 'q', 'r'], combination: ['m', 'n', 'o', 'x'], plate: ['fee', 'cap'] };

/** Every cell shows its own rate, so that a label proves which cell it sits on. */
const view = createView(
  fakeSource(AXES, (account, product, metric) => {
    const digits = [AXES.accounts.indexOf(account), AXES.products.indexOf(product ?? ''), [...AXES.combination, ...(AXES.plate ?? [])].indexOf(metric)].map((i) => Math.max(i, 0));
    return { status: 'resolved', entries: [{ rule_id: 'now', state: 'value', value: { ...RATE, rate: `0.${digits.join('')}` } }] };
  }),
);

const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Point, b: Point): Point => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const key = (cell: { account: string; product?: string; metric: string }) => `${cell.account}/${cell.product ?? '-'}/${cell.metric}`;

/** The screen's right and up, from where the front view stands. */
function screen(cube: CubeModel) {
  const { toward, up } = cube.focus!;
  const right = cross(up, toward);
  return {
    toward,
    up,
    right,
    /** Top to bottom, then left to right. */
    reading: (a: Point, b: Point) => dot(b, up) - dot(a, up) || dot(a, right) - dot(b, right),
  };
}

/**
 * The cells of the slice's tables in the order a front view reads them. The cube always runs accounts across, so the
 * product and metric slices read the table `view.slice` makes with its rows and columns swapped.
 */
function reading<Item>(slice: Slice, pick: (row: string, column: string, one: SliceTable, cell: SliceTable['cells'][number][number]) => Item): Item[] {
  const swapped = slice.axis !== 'account';
  return [slice.combination, slice.account].flatMap((one) => {
    if (one === undefined) return [];
    const at = (row: number, column: number) => pick(one.rows[row]!.id, one.columns[column]!.id, one, one.cells[row]![column]!);
    const rows = one.rows.map((_, row) => row);
    const columns = one.columns.map((_, column) => column);
    return swapped ? columns.flatMap((column) => rows.map((row) => at(row, column))) : rows.flatMap((row) => columns.map((column) => at(row, column)));
  });
}

const keysOf = (slice: Slice) => reading(slice, (row, column, one) => key({ [slice.axis]: slice.id, [one.rowAxis]: row, [one.columnAxis]: column } as { account: string; product?: string; metric: string }));

const SLICES: readonly (readonly [string, CubeAxisName, string, Point, Point])[] = [
  ['계좌', 'account', 'b', [-1, 0, 0], [0, 1, 0]],
  ['상품', 'product', 'q', [0, 1, 0], [0, 0, -1]],
  ['큐브 항목', 'metric', 'n', [0, 0, 1], [0, 1, 0]],
  ['계좌 단위 항목', 'metric', 'cap', [0, 0, 1], [0, 1, 0]],
];

for (const [name, axis, id, toward, up] of SLICES) {
  const cube = view.cube({ date: DATE, view: { mode: 'front', axis, id } });
  const slice = view.slice({ date: DATE, axis, id });
  const { reading: byScreen, right } = screen(cube);
  const shown = cube.cells.filter((cell) => !cell.dimmed);
  const onScreen = (cells: readonly CubeCell[]) => [...cells].sort((a, b) => byScreen(a.at, b.at));
  const headersAt = (axisName: CubeAxisName, away: Point) => cube.headers.filter((header) => header.axis === axisName && dot(header.away, away) === 1);
  const names = (headers: readonly CubeHeader[], order: (a: Point, b: Point) => number) => [...headers].sort((a, b) => order(a.at, b.at)).map((header) => header.id);
  const topToBottom = (a: Point, b: Point) => dot(b, up) - dot(a, up);
  const leftToRight = (a: Point, b: Point) => dot(a, right) - dot(b, right);

  test(`${name}: 정면은 ${JSON.stringify(toward)} 에서 보고 위는 ${JSON.stringify(up)} 이다`, () => {
    assert.deepStrictEqual([cube.focus?.toward, cube.focus?.up], [toward, up]);
  });

  test(`${name}: 정면에서 위에서 아래로 왼쪽에서 오른쪽으로 읽은 칸은 2D 표의 칸 순서와 같다`, () => {
    assert.deepStrictEqual(onScreen(shown).map(key), keysOf(slice));
  });

  test(`${name}: 정면에서 읽은 칸의 글자는 2D 표의 칸과 같다`, () => {
    const texts = reading(slice, (_row, _column, _one, cell) => cell.text);

    assert.deepStrictEqual(onScreen(shown).map((cell) => cell.label?.text), texts);
  });

  if (axis === 'account') {
    test(`${name}: 행 이름은 위에서 아래로 상품 순서이고 열 이름은 왼쪽에서 오른쪽으로 항목 순서이다`, () => {
      assert.deepStrictEqual(names(headersAt('product', [-right[0], -right[1], -right[2]]), topToBottom), slice.combination?.rows.map((row) => row.id));
      assert.deepStrictEqual(names(headersAt('metric', up), leftToRight), slice.combination?.columns.map((column) => column.id));
      assert.deepStrictEqual(names(headersAt('metric', [-up[0], -up[1], -up[2]]), leftToRight), slice.account?.columns.map((column) => column.id));
    });
  } else if (axis === 'product') {
    test(`${name}: 행 이름은 위에서 아래로 항목 순서이고 열 이름은 왼쪽에서 오른쪽으로 계좌 순서이다`, () => {
      assert.deepStrictEqual(names(headersAt('metric', [-right[0], -right[1], -right[2]]), topToBottom), slice.combination?.columns.map((column) => column.id));
      assert.deepStrictEqual(names(headersAt('account', up), leftToRight), slice.combination?.rows.map((row) => row.id));
    });
  } else if (slice.combination !== undefined) {
    test(`${name}: 행 이름은 위에서 아래로 상품 순서이고 열 이름은 왼쪽에서 오른쪽으로 계좌 순서이다`, () => {
      assert.deepStrictEqual(names(headersAt('product', [-right[0], -right[1], -right[2]]), topToBottom), slice.combination?.columns.map((column) => column.id));
      assert.deepStrictEqual(names(headersAt('account', up), leftToRight), slice.combination?.rows.map((row) => row.id));
    });
  } else {
    test(`${name}: 한 줄로 놓여 계좌가 왼쪽에서 오른쪽으로 2D 표의 행 순서대로 이름이 붙는다`, () => {
      assert.deepStrictEqual(names(headersAt('account', up), leftToRight), slice.account?.rows.map((row) => row.id));
    });
  }
}
