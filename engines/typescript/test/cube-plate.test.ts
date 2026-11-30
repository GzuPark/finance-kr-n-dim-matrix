import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createView } from '../src/index.ts';
import type { CubeCell, CubeModel, CubeView } from '../src/index.ts';
import { DATE, fakeSource, plateY, RATE, UNKNOWN, valued } from './support/cube-source.ts';
import type { Axes } from './support/cube-source.ts';

/** Three accounts, three products, four cube metrics and two plate metrics. The plate row stands directly under the lowest product row. */
const AXES: Axes = { accounts: ['a', 'b', 'c'], products: ['p', 'q', 'r'], combination: ['m', 'n', 'o', 'x'], plate: ['fee', 'cap'] };
const PLATE_Y = plateY(3);
const view = createView(fakeSource(AXES, () => valued(RATE)));
const cubeOf = (shown: CubeView, source = view): CubeModel => source.cube({ date: DATE, view: shown });
const plateOf = (cube: CubeModel): CubeCell[] => cube.cells.filter((cell) => cell.product === undefined);
const key = (cell: CubeCell) => `${cell.account}/${cell.metric}`;

test('전체 보기에는 계좌 단위 항목의 칸도 축도 없다', () => {
  const cube = cubeOf({ mode: 'full' });

  assert.deepStrictEqual(plateOf(cube), []);
  assert.equal(cube.cells.length, 3 * 3 * 4);
  assert.deepStrictEqual(cube.axes.map(({ axis, text }) => [axis, text]), [['account', '계좌'], ['product', '상품'], ['metric', '항목']]);
});

for (const mode of ['slice', 'front'] as const) {
  test(`${mode}: 계좌의 단면에는 그 계좌의 판의 칸만 큐브 칸과 함께 빠진다`, () => {
    const plate = plateOf(cubeOf({ mode, axis: 'account', id: 'b' }));

    assert.deepStrictEqual(plate.map(key), ['b/fee', 'b/cap']);
    assert.deepStrictEqual(plate.map((cell) => [cell.dimmed, cell.at]), [[false, [-3, PLATE_Y, -0.5]], [false, [-3, PLATE_Y, 0.5]]]);
  });

  test(`${mode}: 계좌 단위 항목의 단면에는 그 항목의 줄만 있고 큐브의 칸은 모두 흐리다`, () => {
    const cube = cubeOf({ mode, axis: 'metric', id: 'cap' });

    assert.deepStrictEqual(plateOf(cube).map(key), ['a/cap', 'b/cap', 'c/cap']);
    assert.ok(plateOf(cube).every((cell) => !cell.dimmed && cell.at[1] === PLATE_Y && cell.at[2] === 2.5));
    assert.ok(cube.cells.filter((cell) => cell.product !== undefined).every((cell) => cell.dimmed));
    assert.equal(cube.cells.length, 3 * 3 * 4 + 3);
  });

  test(`${mode}: 상품의 단면과 조합 항목의 단면에는 판의 칸이 없다`, () => {
    for (const shown of [{ mode, axis: 'product', id: 'q' }, { mode, axis: 'metric', id: 'n' }] as const) {
      assert.deepStrictEqual(plateOf(cubeOf(shown)), [], `${shown.axis} ${shown.id}`);
    }
  });
}

test('slice: 계좌의 단면에도 계좌 단위 항목의 축은 없다', () => {
  const cube = cubeOf({ mode: 'slice', axis: 'account', id: 'a' });

  assert.deepStrictEqual(cube.axes.map(({ axis }) => axis), ['account', 'product', 'metric']);
});

test('계좌 단위 항목만 규칙이 있으면 전체 보기는 칸도 축도 없고 단면은 그 줄만 있다', () => {
  const plateOnly = createView(fakeSource(AXES, (_a, product) => (product === undefined ? valued(RATE) : UNKNOWN)));

  assert.deepStrictEqual(cubeOf({ mode: 'full' }, plateOnly).cells, []);
  assert.deepStrictEqual(cubeOf({ mode: 'full' }, plateOnly).axes, []);
  assert.deepStrictEqual(cubeOf({ mode: 'slice', axis: 'account', id: 'b' }, plateOnly).cells.map(key), ['b/fee', 'b/cap']);
  assert.deepStrictEqual(cubeOf({ mode: 'slice', axis: 'account', id: 'b' }, plateOnly).axes, []);
  assert.deepStrictEqual(cubeOf({ mode: 'slice', axis: 'metric', id: 'cap' }, plateOnly).cells.map(key), ['a/cap', 'b/cap', 'c/cap']);
});
