import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createView } from '../src/index.ts';
import type { CellRef, CubeCell, CubeModel, CubeView } from '../src/index.ts';
import { DATE, fakeSource, RATE, UNKNOWN, valued } from './support/cube-source.ts';
import type { Axes } from './support/cube-source.ts';

const AXES: Axes = { accounts: ['a', 'b', 'c'], products: ['p', 'q', 'r'], combination: ['m', 'n', 'o', 'x'], plate: ['fee', 'cap'] };
const view = createView(fakeSource(AXES, (_account, product, metric) => (metric === 'x' && product === 'q' ? UNKNOWN : valued(RATE))));
const cubeOf = (selection: unknown, shown?: CubeView, accounts?: readonly string[]): CubeModel =>
  view.cube({ date: DATE, ...(shown && { view: shown }), ...(accounts && { accounts }), selection: selection as CellRef });
const selectedOf = (cube: CubeModel): CubeCell[] => cube.cells.filter((cell) => cell.selected);

test('고른 칸 하나만 선택됨이고 나머지는 아니다', () => {
  const cube = cubeOf({ account: 'b', product: 'q', metric: 'n' });

  assert.deepStrictEqual(selectedOf(cube).map(({ account, product, metric }) => ({ account, product, metric })), [{ account: 'b', product: 'q', metric: 'n' }]);
  assert.equal(cube.cells.length - 1, cube.cells.filter((cell) => !cell.selected).length);
});

test('고르지 않으면 어느 칸도 선택되지 않았다', () => {
  const cube = view.cube({ date: DATE });

  assert.ok(cube.cells.length > 0 && cube.cells.every((cell) => cell.selected === false));
});

test('판의 칸은 상품 없이 고른다', () => {
  const cube = cubeOf({ account: 'a', metric: 'fee' }, { mode: 'slice', axis: 'account', id: 'a' });

  assert.deepStrictEqual(selectedOf(cube).map(({ account, metric }) => [account, metric]), [['a', 'fee']]);
});

test('블록이 없는 빈 칸도 고를 수 있다', () => {
  const [cell] = selectedOf(cubeOf({ account: 'a', product: 'q', metric: 'x' }));

  assert.equal(cell?.shape, 'empty');
});

test('흐려진 칸은 선택되지 않는다', () => {
  const cube = cubeOf({ account: 'b', product: 'q', metric: 'n' }, { mode: 'slice', axis: 'account', id: 'a' });

  assert.deepStrictEqual(selectedOf(cube), []);
});

test('단면 안의 칸은 단면에서도 선택된다', () => {
  const cube = cubeOf({ account: 'a', product: 'q', metric: 'n' }, { mode: 'slice', axis: 'account', id: 'a' });

  assert.equal(selectedOf(cube).length, 1);
});

for (const [name, selection] of [
  ['넣지 않은 계좌', { account: 'b', product: 'q', metric: 'n' }],
  ['모델에 없는 항목', { account: 'a', product: 'q', metric: 'zzz' }],
  ['전체 보기에 없는 판의 칸', { account: 'a', metric: 'fee' }],
  ['틀린 모양', { account: 1, metric: {} }],
  ['객체가 아닌 값', 'a'],
  ['null', null],
] as const) {
  test(`${name}를 고르면 던지지 않고 어디도 선택되지 않는다`, () => {
    assert.deepStrictEqual(selectedOf(cubeOf(selection, undefined, name === '넣지 않은 계좌' ? ['a', 'c'] : undefined)), []);
  });
}
