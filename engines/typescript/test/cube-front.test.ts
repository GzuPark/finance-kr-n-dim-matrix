import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix, createView } from '../src/index.ts';
import type { CubeModel, CubeView, DisplayTableCell } from '../src/index.ts';
import { DATE, fakeSource, plateY, RATE, stated, valued } from './support/cube-source.ts';
import type { Axes } from './support/cube-source.ts';
import { readContractInput } from './support/datasets.ts';

/** Three accounts and products, four cube metrics and two plate metrics. right = 1, top = 1, front = 1.5, plate front = 0.5. */
const AXES: Axes = { accounts: ['a', 'b', 'c'], products: ['p', 'q', 'r'], combination: ['m', 'n', 'o', 'x'], plate: ['fee', 'cap'] };
const view = createView(fakeSource(AXES, () => valued(RATE)));
const cubeOf = (shown: CubeView, include_pending?: boolean): CubeModel => view.cube({ date: DATE, view: shown, ...(include_pending !== undefined && { include_pending }) });

const FOCUS: readonly (readonly [string, CubeView, object])[] = [
  ['큐브 항목은 앞에서 본다', { mode: 'front', axis: 'metric', id: 'n' }, { center: [0, 0, 3.5], toward: [0, 0, 1], up: [0, 1, 0], width: 3, height: 3 }],
  ['계좌 단위 항목은 판의 한 줄을 앞에서 본다', { mode: 'front', axis: 'metric', id: 'cap' }, { center: [0, plateY(3), 2.5], toward: [0, 0, 1], up: [0, 1, 0], width: 3, height: 1 }],
  ['계좌는 왼쪽에서 보고 판까지 덮는다', { mode: 'front', axis: 'account', id: 'c' }, { center: [-3, (1 + plateY(3)) / 2, 0], toward: [-1, 0, 0], up: [0, 1, 0], width: 4, height: 1 - plateY(3) + 1 }],
  ['상품은 위에서 보고 위쪽이 큐브의 뒤이다', { mode: 'front', axis: 'product', id: 'q' }, { center: [0, 3, 0], toward: [0, 1, 0], up: [0, 0, -1], width: 3, height: 4 }],
];

for (const [name, shown, focus] of FOCUS) {
  test(`${name}`, () => {
    assert.deepStrictEqual(cubeOf(shown).focus, focus);
  });
}

test('정면이 아니면 시선이 없다', () => {
  assert.ok(!('focus' in cubeOf({ mode: 'full' })));
  assert.ok(!('focus' in cubeOf({ mode: 'slice', axis: 'account', id: 'a' })));
});

test('칸이 하나뿐인 단면의 너비와 높이는 한 칸이다', () => {
  const one = createView(fakeSource({ accounts: ['a'], products: ['p'], combination: ['m'] }, () => valued(RATE)));

  assert.deepStrictEqual(one.cube({ date: DATE, view: { mode: 'front', axis: 'product', id: 'p' } }).focus, { center: [0, 2, 0], toward: [0, 1, 0], up: [0, 0, -1], width: 1, height: 1 });
});

test('정면에서는 단면의 칸에만 글자가 있고 다른 보기에서는 어느 칸에도 없다', () => {
  const front = cubeOf({ mode: 'front', axis: 'product', id: 'p' });

  assert.ok(front.cells.every((cell) => (cell.dimmed ? cell.label === undefined : cell.label?.text === '0.1%')));
  for (const shown of [{ mode: 'full' }, { mode: 'slice', axis: 'product', id: 'p' }] as const) {
    assert.ok(cubeOf(shown).cells.every((cell) => cell.label === undefined));
  }
});

test('글자가 비어 있는 칸에는 글자가 없고 불가나 해당 없음의 칸에는 있다', () => {
  const source = fakeSource({ accounts: ['a', 'b'], products: ['p'], combination: ['m', 'n'] }, (account, _product, metric) =>
    metric === 'n' ? (account === 'a' ? stated('not_applicable') : { status: 'unknown', entries: [] }) : valued(RATE),
  );
  const cells = createView(source).cube({ date: DATE, view: { mode: 'front', axis: 'product', id: 'p' } }).cells;

  assert.deepStrictEqual(cells.map(({ account, metric, label }) => [account, metric, label?.text]), [
    ['a', 'm', '0.1%'],
    ['a', 'n', '—'],
    ['b', 'm', '0.1%'],
    ['b', 'n', undefined],
  ]);
});

test('정부안으로 정한 칸은 같은 각주를 같은 번호로 단다', () => {
  const source = fakeSource({ accounts: ['a'], products: ['p', 'q'], combination: ['m'] }, (_a, product) => valued(RATE, product === 'q' ? 'later' : 'now'));
  const front = createView(source).cube({ date: DATE, include_pending: true, view: { mode: 'front', axis: 'metric', id: 'm' } });

  assert.deepStrictEqual(front.cells.map((cell) => cell.label?.marks), [undefined, [1]]);
});

const key = (at: { account?: string; product?: string; metric?: string }) => `${at.account}/${at.product ?? '-'}/${at.metric}`;
const contract = createView(createMatrix(await readContractInput()));
const REAL: readonly { mode: 'front'; axis: 'account' | 'product' | 'metric'; id: string }[] = [
  { mode: 'front', axis: 'account', id: 'sample_account_e' },
  { mode: 'front', axis: 'metric', id: 'sample_display' },
  { mode: 'front', axis: 'metric', id: 'sample_limit' },
  { mode: 'front', axis: 'product', id: 'sample_p_fn_a' },
];

for (const shown of REAL) {
  test(`${JSON.stringify(shown)} 의 칸마다 글자와 각주 번호는 2D 단면의 같은 자리와 같다`, () => {
    const query = { date: '2026-06-01', include_pending: true } as const;
    const cube = contract.cube({ ...query, view: shown });
    const slice = contract.slice({ ...query, axis: shown.axis, id: shown.id });
    const inTable = new Map(
      [slice.combination, slice.account].flatMap((one) =>
        one === undefined ? [] : one.rows.flatMap((row, r) => one.columns.map((column, c) => [key({ [slice.axis]: slice.id, [one.rowAxis]: row.id, [one.columnAxis]: column.id }), one.cells[r]![c]!] as const)),
      ),
    );
    const cells = cube.cells.filter((cell) => !cell.dimmed);
    const labelOf = (cell: DisplayTableCell) => (cell.text === '' ? undefined : { text: cell.text, ...(cell.kind !== 'blank' && cell.marks !== undefined && { marks: cell.marks }) });

    assert.strictEqual(cells.length, inTable.size);
    assert.deepStrictEqual(
      cells.map((cell) => cell.label),
      cells.map((cell) => labelOf(inTable.get(key(cell))!)),
    );
  });
}

test('계약 데이터의 정면 가운데에는 각주 번호가 달린 칸이 있다', () => {
  const marked = REAL.flatMap((shown) => contract.cube({ date: '2026-06-01', include_pending: true, view: shown }).cells.filter((cell) => cell.label?.marks !== undefined));

  assert.ok(marked.length > 0);
});
