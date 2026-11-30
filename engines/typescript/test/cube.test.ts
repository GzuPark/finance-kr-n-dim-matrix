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
