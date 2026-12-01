import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix, createView, QueryError } from '../src/index.ts';
import { DATE, fakeSource, INHERITED, RATE, UNKNOWN, valued } from './support/cube-source.ts';
import type { Axes } from './support/cube-source.ts';
import { readContractInput } from './support/datasets.ts';

const AXES: Axes = { accounts: ['a', 'b'], products: ['p', 'q', 'r'], combination: ['m', 'n', 'gone'], plate: ['fee', 'cap', 'idle'] };
const answer = (_account: string, _product: string | undefined, metric: string) => (metric === 'gone' || metric === 'idle' ? UNKNOWN : valued(RATE));
const view = createView(fakeSource(AXES, answer));

const MODES = [{ mode: 'full' }, { mode: 'slice', axis: 'account', id: 'a' }, { mode: 'front', axis: 'metric', id: 'fee' }] as const;

test('고를 수 있는 단면은 분류의 차례로 나오고 규칙이 없는 항목은 뺀다', () => {
  assert.deepStrictEqual(view.cube({ date: DATE }).sliceable, {
    account: ['a', 'b'],
    product: ['p', 'q', 'r'],
    metric: ['m', 'n', 'fee', 'cap'],
  });
});

test('고를 수 있는 단면은 어느 보기에서나 같다', () => {
  const [first, ...rest] = MODES.map((shown) => view.cube({ date: DATE, view: shown }).sliceable);
  for (const other of rest) assert.deepStrictEqual(other, first);
});

test('넣은 계좌만 고를 수 있다', () => {
  assert.deepStrictEqual(view.cube({ date: DATE, accounts: ['b'] }).sliceable.account, ['b']);
});

test('조합 항목에 규칙이 없으면 상품은 고를 수 없지만 계좌와 계좌 단위 항목은 고를 수 있다', () => {
  const plateOnly = createView(fakeSource(AXES, (_a, product, metric) => (product !== undefined || metric === 'idle' ? UNKNOWN : valued(RATE))));
  assert.deepStrictEqual(plateOnly.cube({ date: DATE }).sliceable, { account: ['a', 'b'], product: [], metric: ['fee', 'cap'] });
});

test('계좌를 하나도 넣지 않으면 고를 수 있는 것이 없다', () => {
  assert.deepStrictEqual(view.cube({ date: DATE, accounts: [] }).sliceable, { account: [], product: [], metric: [] });
});

test('규칙이 하나도 없으면 고를 수 있는 것이 없다', () => {
  const none = createView(fakeSource(AXES, () => UNKNOWN));
  assert.deepStrictEqual(none.cube({ date: DATE }).sliceable, { account: [], product: [], metric: [] });
});

const inherited = createView(fakeSource(AXES, (_a, product, metric) => (metric === 'gone' ? (product === 'p' ? INHERITED : UNKNOWN) : metric === 'idle' ? UNKNOWN : valued(RATE))));

test('거래 불가를 물려받은 칸과 규칙 없는 칸뿐인 항목은 고를 수 없다', () => {
  assert.deepStrictEqual(inherited.cube({ date: DATE }).sliceable.metric, ['m', 'n', 'fee', 'cap']);
});

test('거래 불가를 물려받은 칸과 규칙 없는 칸뿐인 항목으로 자르면 not_in_cube이다', () => {
  for (const mode of ['slice', 'front'] as const) {
    assert.throws(() => inherited.cube({ date: DATE, view: { mode, axis: 'metric', id: 'gone' } }), (error) => error instanceof QueryError && error.problems.some((problem) => problem.code === 'not_in_cube'));
  }
});

test('고를 수 없다고 한 항목은 규칙이 없는 것이어도 not_in_cube이다', () => {
  for (const id of ['gone', 'idle']) {
    for (const mode of ['slice', 'front'] as const) {
      assert.throws(() => view.cube({ date: DATE, view: { mode, axis: 'metric', id } }), (error) => error instanceof QueryError && error.problems.some((problem) => problem.code === 'not_in_cube'));
    }
  }
});

const AXIS_NAMES = ['account', 'product', 'metric'] as const;
const { taxonomy } = createMatrix(await readContractInput());
const contract = createView(createMatrix(await readContractInput()));
const query = { date: '2026-06-01', include_pending: true, accounts: ['general', 'isa_brokerage'] };
const grid = contract.cube(query);
const known = {
  account: taxonomy.accounts.map(({ id }) => id),
  product: taxonomy.products.map(({ id }) => id),
  metric: taxonomy.metrics.map(({ id }) => id),
};

for (const axis of AXIS_NAMES) {
  for (const mode of ['slice', 'front'] as const) {
    test(`계약 데이터에서 고를 수 있다고 한 ${axis}은 모두 ${mode}으로 잘린다`, () => {
      assert.ok(grid.sliceable[axis].length > 0);
      for (const id of grid.sliceable[axis]) {
        const cube = contract.cube({ ...query, view: { mode, axis, id } });
        assert.ok(cube.cells.some((cell) => !cell.dimmed), `${axis} ${id}`);
      }
    });
  }

  test(`계약 데이터에서 분류에는 있어도 고를 수 없다고 한 ${axis}은 not_in_cube이다`, () => {
    const unlisted = known[axis].filter((id) => !grid.sliceable[axis].includes(id));
    for (const id of unlisted) {
      for (const mode of ['slice', 'front'] as const) {
        assert.throws(
          () => contract.cube({ ...query, view: { mode, axis, id } }),
          (error) => error instanceof QueryError && error.problems.some((problem) => problem.code === 'not_in_cube'),
        );
      }
    }
  });
}
