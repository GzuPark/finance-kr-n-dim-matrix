import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createView, QueryError } from '../src/index.ts';
import type { CellResult, CubeView, GridQuery, Point, ViewSource } from '../src/index.ts';
import { DATE, fakeSource, INHERITED, plateY, RATE, stated, UNKNOWN, valued } from './support/cube-source.ts';
import type { Answer, Axes } from './support/cube-source.ts';

const ONE: Axes = { accounts: ['a'], products: ['p'], combination: ['m'] };
const cubeOf = (axes: Axes, answer: Answer, view?: CubeView) => createView(fakeSource(axes, answer)).cube({ date: DATE, ...(view && { view }) });
const ON_A = { mode: 'slice', axis: 'account', id: 'a' } as const;
const onlyCell = (result: CellResult, include_pending = false) =>
  createView(fakeSource(ONE, () => result)).cube({ date: DATE, include_pending }).cells[0];
/** Account a's cell, kept in the cube by a rule that answers account b on the same metric. */
const besideRuled = (result: CellResult, include_pending = false) =>
  createView(fakeSource({ ...ONE, accounts: ['a', 'b'] }, (account) => (account === 'a' ? result : valued(RATE)))).cube({ date: DATE, include_pending }).cells[0];

const SHOWN: readonly (readonly [string, CellResult, string])[] = [
  ['비율', valued(RATE), 'value'],
  ['금액', valued({ type: 'amount', amount: 1000, currency: 'KRW' }), 'value'],
  ['기간', valued({ type: 'duration', years: 3 }), 'value'],
  ['요건', valued({ type: 'text', text: '가입 요건' }), 'value'],
  ['한도 없음', stated('unlimited'), 'value'],
  ['가입 제한 없음', stated('no_enrollment_requirement'), 'value'],
  ['비과세', stated('exempt'), 'exempt'],
  ['과세이연', stated('deferred'), 'deferred'],
  ['가능', stated('allowed'), 'allowed'],
];

for (const [name, result, tone] of SHOWN) {
  test(`${name} 칸은 ${tone} 색의 블록이다`, () => {
    assert.deepStrictEqual(onlyCell(result), { account: 'a', product: 'p', metric: 'm', at: [0, 0, 0], dimmed: false, selected: false, shape: 'block', tone });
  });
}

test('해당 없음 칸은 빈칸이다', () => {
  assert.deepStrictEqual(onlyCell(stated('not_applicable')), { account: 'a', product: 'p', metric: 'm', at: [0, 0, 0], dimmed: false, selected: false, shape: 'empty' });
});

test('불가 칸은 빈칸이다', () => {
  assert.deepStrictEqual(besideRuled(INHERITED), { account: 'a', product: 'p', metric: 'm', at: [-0.5, 0, 0], dimmed: false, selected: false, shape: 'empty' });
});

test('정부안으로 정한 블록은 pending 색이다', () => {
  assert.deepStrictEqual(onlyCell(valued(RATE, 'later'), true), { account: 'a', product: 'p', metric: 'm', at: [0, 0, 0], dimmed: false, selected: false, shape: 'block', tone: 'pending' });
});

test('정부안으로 정한 비과세도 pending 색이다', () => {
  assert.deepStrictEqual(onlyCell(stated('exempt', 'later'), true), { account: 'a', product: 'p', metric: 'm', at: [0, 0, 0], dimmed: false, selected: false, shape: 'block', tone: 'pending' });
});

test('정부안으로 정한 불가 칸은 빈칸 그대로이다', () => {
  assert.deepStrictEqual(besideRuled({ status: 'ineligible', entries: [], eligibility_rule: 'later' }, true)?.shape, 'empty');
});

test('격자는 한 번만 읽고 날짜만 넘긴다', () => {
  const asked: GridQuery[] = [];

  createView(fakeSource(ONE, () => valued(RATE), asked)).cube({ date: DATE });

  assert.deepStrictEqual(asked, [{ date: DATE }]);
});

test('계좌와 정부안 포함 여부를 적으면 그대로 격자에 넘긴다', () => {
  const asked: GridQuery[] = [];

  createView(fakeSource(ONE, () => valued(RATE), asked)).cube({ date: DATE, accounts: ['a'], include_pending: false });

  assert.deepStrictEqual(asked, [{ date: DATE, accounts: ['a'], include_pending: false }]);
});

test('격자의 QueryError 는 그대로 나온다', () => {
  const error = new QueryError([{ code: 'invalid_date', key: 'date', date: 'x', message: '날짜' }]);
  const source: ViewSource = {
    ...fakeSource(ONE, () => UNKNOWN),
    grid: () => {
      throw error;
    },
  };

  assert.throws(() => createView(source).cube({ date: 'x' }), (thrown) => thrown === error);
});

test('돌려받은 큐브를 고쳐도 다음 큐브에 영향이 없다', () => {
  const view = createView(fakeSource(ONE, () => valued(RATE)));
  const first = view.cube({ date: DATE });
  (first.cells as unknown[]).length = 0;
  (first.accounts as string[]).length = 0;

  assert.deepStrictEqual(view.cube({ date: DATE }).cells.length, 1);
  assert.deepStrictEqual(view.cube({ date: DATE }).accounts, ['a']);
});

const SMALL: Axes = { accounts: ['a', 'b'], products: ['p', 'q'], combination: ['m', 'n'] };
const positions = (cube: ReturnType<typeof cubeOf>) => cube.cells.map(({ account, product, metric, at }) => [account, product, metric, ...at]);

test('계좌는 가로, 상품은 세로, 항목은 앞뒤로 놓고 첫 항목이 뒤에 오며 큐브의 가운데가 원점이다', () => {
  const cube = cubeOf(SMALL, () => valued(RATE));

  assert.deepStrictEqual(positions(cube), [
    ['a', 'p', 'm', -0.5, 0.5, -0.5],
    ['a', 'p', 'n', -0.5, 0.5, 0.5],
    ['a', 'q', 'm', -0.5, -0.5, -0.5],
    ['a', 'q', 'n', -0.5, -0.5, 0.5],
    ['b', 'p', 'm', 0.5, 0.5, -0.5],
    ['b', 'p', 'n', 0.5, 0.5, 0.5],
    ['b', 'q', 'm', 0.5, -0.5, -0.5],
    ['b', 'q', 'n', 0.5, -0.5, 0.5],
  ]);
});

test('칸이 셋씩이면 가운데 칸이 원점에 놓인다', () => {
  const cube = cubeOf({ accounts: ['a', 'b', 'c'], products: ['p', 'q', 'r'], combination: ['m', 'n', 'o'] }, () => valued(RATE));

  assert.deepStrictEqual(cube.cells.find((cell) => cell.account === 'b' && cell.product === 'q' && cell.metric === 'n')?.at, [0, 0, 0]);
});

test('큐브의 계좌는 격자가 알린 계좌이다', () => {
  assert.deepStrictEqual(cubeOf(SMALL, () => valued(RATE)).accounts, ['a', 'b']);
});

test('넣을 계좌를 정하면 그 계좌만 놓는다', () => {
  const cube = createView(fakeSource(SMALL, () => valued(RATE))).cube({ date: DATE, accounts: ['b'] });

  assert.deepStrictEqual(cube.accounts, ['b']);
  assert.deepStrictEqual(new Set(cube.cells.map((cell) => cell.account)), new Set(['b']));
  assert.deepStrictEqual(cube.cells.find((cell) => cell.product === 'p' && cell.metric === 'm')?.at, [0, 0.5, -0.5]);
});

test('계좌를 하나도 넣지 않으면 큐브가 비어 있다', () => {
  const cube = createView(fakeSource(SMALL, () => valued(RATE))).cube({ date: DATE, accounts: [] });

  assert.deepStrictEqual(cube, { accounts: [], cells: [], axes: [], view: { mode: 'full' }, sliceable: { account: [], product: [], metric: [] }, headers: [] });
});

test('모든 칸이 규칙 없음인 항목은 큐브에서 빠지고 남은 항목이 다시 자리를 잡는다', () => {
  const cube = cubeOf({ ...ONE, combination: ['m', 'empty', 'n'] }, (_a, _p, metric) => (metric === 'empty' ? UNKNOWN : valued(RATE)));

  assert.deepStrictEqual(positions(cube), [
    ['a', 'p', 'm', 0, 0, -0.5],
    ['a', 'p', 'n', 0, 0, 0.5],
  ]);
});

test('규칙 없는 칸이 섞인 항목은 모든 칸을 두고 규칙 없는 칸은 빈칸이다', () => {
  const cube = cubeOf(SMALL, (account, _p, metric) => (metric === 'n' && account === 'a' ? UNKNOWN : valued(RATE)));

  assert.deepStrictEqual(cube.cells.filter((cell) => cell.metric === 'n').map((cell) => [cell.account, cell.shape]), [
    ['a', 'empty'],
    ['a', 'empty'],
    ['b', 'block'],
    ['b', 'block'],
  ]);
});

test('해당 없음뿐인 항목은 규칙이 있는 것이므로 빠지지 않는다', () => {
  const cube = cubeOf(ONE, () => stated('not_applicable'));

  assert.deepStrictEqual(cube.cells.map((cell) => cell.shape), ['empty']);
});

test('거래 불가를 물려받은 칸과 규칙 없는 칸뿐인 항목은 큐브에서 빠진다', () => {
  const cube = cubeOf({ ...ONE, products: ['p', 'q'], combination: ['m', 'idle'] }, (_a, product, metric) => (metric !== 'idle' ? valued(RATE) : product === 'p' ? INHERITED : UNKNOWN));

  assert.deepStrictEqual([...new Set(cube.cells.map((cell) => cell.metric))], ['m']);
});

test('자기 규칙이 불가라고 답한 칸뿐인 항목은 빠지지 않는다', () => {
  const cube = cubeOf(ONE, () => stated('ineligible'));

  assert.deepStrictEqual(cube.cells.map((cell) => cell.metric), ['m']);
});

test('거래 불가를 물려받은 칸 사이에 규칙이 답한 칸이 하나라도 있으면 항목은 모든 칸을 둔다', () => {
  const cube = cubeOf(SMALL, (account, product, metric) => (metric === 'n' && !(account === 'a' && product === 'p') ? INHERITED : valued(RATE)));

  assert.deepStrictEqual(cube.cells.filter((cell) => cell.metric === 'n').map((cell) => [cell.account, cell.product]), [
    ['a', 'p'],
    ['a', 'q'],
    ['b', 'p'],
    ['b', 'q'],
  ]);
});

const PLATED: Axes = { ...SMALL, plate: ['fee', 'cap'] };

test('계좌 단위 항목은 상품 없이 큐브 아래 판에 계좌와 같은 가로 자리로 놓인다', () => {
  const cube = cubeOf(PLATED, () => valued(RATE), ON_A);
  const plate = cube.cells.filter((cell) => cell.product === undefined);
  const lowest = Math.min(...cube.cells.filter((cell) => cell.product !== undefined).map((cell) => cell.at[1]));

  assert.deepStrictEqual(plate.map(({ account, metric, at: [x, , z] }) => [account, metric, x, z]), [
    ['a', 'fee', -2.5, -0.5],
    ['a', 'cap', -2.5, 0.5],
  ]);
  assert.ok(plate.every((cell) => cell.at[1] === plate[0]?.at[1]), '판의 칸은 한 높이에 놓인다');
  assert.equal(plate[0]?.at[1], lowest - 1.25, '가장 아래 상품 줄 바로 아래에 작은 틈만 두고 놓인다');
});

test('조합 칸이 먼저, 판의 칸이 나중에 나온다', () => {
  const cube = cubeOf(PLATED, () => valued(RATE), ON_A);

  assert.deepStrictEqual(cube.cells.map((cell) => cell.product === undefined), [...Array(8).fill(false), true, true]);
});

test('판의 칸에도 같은 모양과 색을 쓴다', () => {
  const cube = cubeOf({ ...ONE, plate: ['fee'] }, (_a, product) => (product === undefined ? stated('exempt') : valued(RATE)), ON_A);

  assert.deepStrictEqual(cube.cells.at(-1), { account: 'a', metric: 'fee', at: [-2, plateY(1), 0], dimmed: false, selected: false, shape: 'block', tone: 'exempt' });
});

test('모든 칸이 규칙 없음인 계좌 단위 항목도 큐브에서 빠진다', () => {
  const cube = cubeOf(PLATED, (_a, product, metric) => (product === undefined && metric === 'fee' ? UNKNOWN : valued(RATE)), ON_A);

  assert.deepStrictEqual(cube.cells.filter((cell) => cell.product === undefined).map((cell) => [cell.metric, cell.at[2]]), [['cap', 0]]);
});

test('판의 높이는 조합 항목이 빠져도 상품의 수로 정해진다', () => {
  const cube = cubeOf({ ...ONE, products: ['p', 'q', 'r'], combination: ['m', 'gone'], plate: ['fee'] }, (_a, _p, metric) => (metric === 'gone' ? UNKNOWN : valued(RATE)), ON_A);

  assert.deepStrictEqual(cube.cells.at(-1)?.at, [-2, plateY(3), 0]);
});

type Cube = ReturnType<typeof cubeOf>;
type Axis = Cube['axes'][number];
const find = (cube: Cube, axis: Axis['axis']) => cube.axes.find((candidate) => candidate.axis === axis);
const coordinateOf = (axis: Axis['axis']): 0 | 1 | 2 => (axis === 'account' ? 0 : axis === 'product' ? 1 : 2);

test('축은 계좌, 상품, 항목의 차례로 고정된 낱말 제목을 단다', () => {
  assert.deepStrictEqual(
    cubeOf(PLATED, () => valued(RATE)).axes.map(({ axis, text }) => [axis, text]),
    [
      ['account', '계좌'],
      ['product', '상품'],
      ['metric', '항목'],
    ],
  );
});

test('계좌를 하나도 넣지 않으면 축이 없다', () => {
  assert.deepStrictEqual(createView(fakeSource(PLATED, () => valued(RATE))).cube({ date: DATE, accounts: [] }).axes, []);
});

test('조합 항목이 모두 빠지면 축이 하나도 없다', () => {
  const answer = (_a: string, product: string | undefined) => (product === undefined ? valued(RATE) : UNKNOWN);

  assert.deepStrictEqual(cubeOf({ ...ONE, plate: ['fee'] }, answer).axes, []);
  assert.deepStrictEqual(cubeOf({ ...ONE, plate: ['fee'] }, answer, ON_A).axes, []);
});

test('모든 축은 후보를 하나 이상 가지고 후보의 자리는 서로 다르다', () => {
  for (const { axis, edges } of cubeOf(PLATED, () => valued(RATE)).axes) {
    assert.ok(edges.length >= 1);
    assert.equal(new Set(edges.map(({ from, to }) => `${from}|${to}`)).size, edges.length, `${axis} 축의 후보가 겹치지 않는다`);
  }
});

test('선는 자기 축과 나란하고 축의 차례를 따라 첫 칸에서 마지막 칸까지 칸 반 개씩 더 뻗는다', () => {
  const cube = cubeOf({ accounts: ['a', 'b', 'c'], products: ['p', 'q'], combination: ['m', 'n', 'o', 'r'], plate: ['fee', 'cap'] }, () => valued(RATE));
  const first = (axis: Axis) => (axis.axis === 'product' ? [1, -1] : [-1, 1]);

  for (const axis of cube.axes) {
    const own = coordinateOf(axis.axis);
    const counts = { account: 3, product: 2, metric: 4 }[axis.axis];
    for (const { from, to } of axis.edges) {
      assert.deepStrictEqual([from[own], to[own]], first(axis).map((sign) => (sign * counts) / 2), `${axis.text} 선가 칸의 줄을 덮는다`);
      for (const other of [0, 1, 2].filter((index) => index !== own)) assert.equal(from[other], to[other], `${axis.text} 선가 축과 나란하다`);
    }
  }
});

test('칸이 하나뿐인 축의 선도 한 칸 길이이다', () => {
  const cube = cubeOf({ ...ONE, plate: ['fee'] }, () => valued(RATE));

  for (const { text, edges } of cube.axes) {
    for (const { from, to } of edges) assert.equal(Math.hypot(...from.map((value, i) => value - to[i]!)), 1, `${text} 선의 길이`);
  }
});

test('후보의 방향은 한 축을 따르는 단위 벡터이고 선의 축과는 다른 축이다', () => {
  for (const axis of cubeOf(PLATED, () => valued(RATE)).axes) {
    for (const { away } of axis.edges) {
      assert.equal(Math.hypot(...away), 1);
      assert.equal(away.filter((part) => part !== 0).length, 1);
      assert.equal(away[coordinateOf(axis.axis)], 0, `${axis.text} 의 방향이 선와 겹치지 않는다`);
    }
  }
});

test('모든 후보의 선는 칸들의 바깥에 놓이고 방향은 칸에서 멀어지는 쪽이다', () => {
  const cube = cubeOf(PLATED, () => valued(RATE));

  for (const axis of cube.axes) {
    for (const { from, to, away } of axis.edges) {
      const outward = away.findIndex((part) => part !== 0);
      const sign = away[outward] ?? 0;
      for (const end of [from, to]) {
        for (const cell of cube.cells) assert.ok((end[outward]! - cell.at[outward]!) * sign > 0, `${axis.text} 가 칸의 바깥쪽이다`);
      }
    }
  }
});

test('가장 먼저 쓸 후보는 계좌는 큐브 위, 상품과 조합 항목은 왼쪽이다', () => {
  const cube = cubeOf(PLATED, () => valued(RATE));
  const first = (axis: Axis['axis']) => find(cube, axis)?.edges[0].away.join();

  assert.deepStrictEqual([first('account'), first('product'), first('metric')], ['0,1,0', '-1,0,0', '-1,0,0']);
});

test('상품의 후보는 왼쪽 앞, 오른쪽 앞, 왼쪽 뒤, 오른쪽 뒤의 차례이다', () => {
  const edges = find(cubeOf(PLATED, () => valued(RATE)), 'product')!.edges;

  assert.deepStrictEqual(edges.map(({ away }) => away.join()), ['-1,0,0', '1,0,0', '-1,0,0', '1,0,0']);
  const [a, b, c, d] = edges.map(({ from }) => from) as [Point, Point, Point, Point];
  assert.ok(a[0] < 0 && a[2] > 0 && b[0] > 0 && b[2] === a[2] && c[0] === a[0] && c[2] < 0 && d[0] === b[0] && d[2] === c[2]);
});

test('계좌의 후보는 큐브 위의 뒤쪽 다음에 앞쪽이다', () => {
  const [back, front] = find(cubeOf(PLATED, () => valued(RATE)), 'account')!.edges.map(({ from }) => from);

  assert.ok(back![2] < 0 && front![2] > 0 && back![1] === front![1] && back![1] > 0);
});

test('조합 항목의 후보는 왼쪽 위, 오른쪽 아래, 오른쪽 위, 왼쪽 아래의 차례이다', () => {
  const edges = find(cubeOf(PLATED, () => valued(RATE)), 'metric')!.edges;

  assert.deepStrictEqual(edges.map(({ away }) => away.join()), ['-1,0,0', '1,0,0', '1,0,0', '-1,0,0']);
  const [a, b, c, d] = edges.map(({ from }) => from) as [Point, Point, Point, Point];
  assert.ok(a[0] < 0 && c[0] > 0 && b[0] > 0 && d[0] < 0);
  assert.ok(a[1] > b[1] && c[1] === a[1] && d[1] === b[1]);
});

const AXIS_DISTANCE = 0.7;

test('축의 선은 비껴 놓인 방향마다 가장 바깥 칸의 중심에서 정한 거리만큼 떨어져 있다', () => {
  const cube = cubeOf(PLATED, () => valued(RATE));

  for (const axis of cube.axes) {
    for (const { from } of axis.edges) {
      for (const other of [0, 1, 2].filter((index) => index !== coordinateOf(axis.axis))) {
        const centres = cube.cells.map((cell) => cell.at[other]!);
        const [low, high] = [Math.min(...centres), Math.max(...centres)];
        if (from[other]! > high) assert.ok(Math.abs(from[other]! - high - AXIS_DISTANCE) < 1e-9, `${axis.text} 선이 위쪽 가장 바깥 칸에서 떨어진 거리`);
        else if (from[other]! < low) assert.ok(Math.abs(low - from[other]! - AXIS_DISTANCE) < 1e-9, `${axis.text} 선이 아래쪽 가장 바깥 칸에서 떨어진 거리`);
      }
    }
  }
});

const EDGES_OF_BLOCKS: Axes = { accounts: ['a', 'b', 'c', 'd'], products: ['p', 'q', 'r'], combination: ['m', 'n', 'o'], plate: ['fee'] };
const blockOnlyInside = (account: string, product: string | undefined, metric: string) =>
  ['b', 'c'].includes(account) && ['p', 'q'].includes(product ?? '') && ['n', 'o'].includes(metric) ? valued(RATE) : stated('not_applicable');
const edgesOf = (cube: Cube, axis: Axis['axis']) => find(cube, axis)!.edges.map(({ from, to }) => [from, to]);

test('축의 선은 빈칸이 아니라 블록의 가장자리에서 정한 거리만큼 떨어져 놓인다', () => {
  const cube = cubeOf(EDGES_OF_BLOCKS, blockOnlyInside);

  assert.deepStrictEqual(edgesOf(cube, 'account'), [
    [[-1, 1.7, 0], [1, 1.7, 0]],
    [[-1, 1.7, 1], [1, 1.7, 1]],
  ]);
  assert.deepStrictEqual(edgesOf(cube, 'product'), [
    [[-1.2, 1.5, 1], [-1.2, -0.5, 1]],
    [[1.2, 1.5, 1], [1.2, -0.5, 1]],
    [[-1.2, 1.5, 0], [-1.2, -0.5, 0]],
    [[1.2, 1.5, 0], [1.2, -0.5, 0]],
  ]);
  assert.deepStrictEqual(edgesOf(cube, 'metric'), [
    [[-1.2, 1.7, -0.5], [-1.2, 1.7, 1.5]],
    [[1.2, 0, -0.5], [1.2, 0, 1.5]],
    [[1.2, 1.7, -0.5], [1.2, 1.7, 1.5]],
    [[-1.2, 0, -0.5], [-1.2, 0, 1.5]],
  ]);
});

test('블록이 하나도 없으면 축의 선은 칸 전체를 기준으로 놓인다', () => {
  const cube = cubeOf(EDGES_OF_BLOCKS, () => stated('not_applicable'));

  assert.deepStrictEqual(edgesOf(cube, 'account')[0], [[-2, 1.7, -1], [2, 1.7, -1]]);
  assert.deepStrictEqual(edgesOf(cube, 'product')[0], [[-2.2, 1.5, 1], [-2.2, -1.5, 1]]);
  assert.deepStrictEqual(edgesOf(cube, 'metric')[1], [[2.2, -1, -1.5], [2.2, -1, 1.5]]);
});

test('조각을 꺼내도 판의 칸이 있어도 축의 선은 전체 큐브의 블록을 따른다', () => {
  const whole = cubeOf(EDGES_OF_BLOCKS, blockOnlyInside).axes;

  assert.deepStrictEqual(cubeOf(EDGES_OF_BLOCKS, blockOnlyInside, ON_A).axes, whole);
  assert.deepStrictEqual(cubeOf(EDGES_OF_BLOCKS, blockOnlyInside, { mode: 'slice', axis: 'product', id: 'p' }).axes, whole);
  assert.deepStrictEqual(cubeOf(EDGES_OF_BLOCKS, blockOnlyInside, { mode: 'slice', axis: 'metric', id: 'n' }).axes, whole);
});
