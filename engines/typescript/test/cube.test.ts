import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createView, QueryError } from '../src/index.ts';
import type { CellResult, GridQuery, GridResult, Rule, Value, ViewSource } from '../src/index.ts';

const DATE = '2026-06-01';

type Axes = {
  readonly accounts: readonly string[];
  readonly products: readonly string[];
  readonly combination: readonly string[];
  readonly plate?: readonly string[];
};
type Answer = (account: string, product: string | undefined, metric: string) => CellResult;

const UNKNOWN: CellResult = { status: 'unknown', entries: [] };
const valued = (value: Value, rule_id = 'now'): CellResult => ({ status: 'resolved', entries: [{ rule_id, state: 'value', value }] });
const stated = (state: 'exempt' | 'deferred' | 'unlimited' | 'no_enrollment_requirement' | 'allowed' | 'not_applicable', rule_id = 'now'): CellResult => ({
  status: 'resolved',
  entries: [{ rule_id, state }],
});
const RATE: Value = { type: 'rate', rate: '0.001', base: 'sale_proceeds' };

const member = (id: string) => ({ id, name: `${id} 이름` });

/** A source whose grid has the given axes and whose cells come from `answer`. It follows the real grid order. */
function fakeSource(axes: Axes, answer: Answer, asked: GridQuery[] = []): ViewSource {
  const metrics = [
    ...axes.combination.map((id) => ({ ...member(id), scope: 'combination' as const })),
    ...(axes.plate ?? []).map((id) => ({ ...member(id), scope: 'account' as const })),
  ];
  return {
    taxonomy: {
      accounts: axes.accounts.map(member),
      products: axes.products.map((id) => ({ ...member(id), kind: 'stock', listing: 'kr' })),
      metrics,
      components: [],
    },
    cell: () => assert.fail('큐브는 칸을 하나씩 묻지 않는다'),
    grid(query) {
      asked.push(query);
      const accounts = query.accounts ?? axes.accounts;
      const result: GridResult<CellResult> = {
        accounts,
        combination: accounts.flatMap((account) =>
          axes.products.flatMap((product) => axes.combination.map((metric) => ({ account, product, metric, result: answer(account, product, metric) }))),
        ),
        account: accounts.flatMap((account) => (axes.plate ?? []).map((metric) => ({ account, metric, result: answer(account, undefined, metric) }))),
      };
      return result;
    },
    rule: (id) => ({ legal_status: id === 'later' ? 'proposed' : 'enacted' }) as Rule,
  };
}

const ONE: Axes = { accounts: ['a'], products: ['p'], combination: ['m'] };
const cubeOf = (axes: Axes, answer: Answer) => createView(fakeSource(axes, answer)).cube({ date: DATE });
const onlyCell = (result: CellResult, include_pending = false) =>
  createView(fakeSource(ONE, () => result)).cube({ date: DATE, include_pending }).cells[0];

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
    assert.deepStrictEqual(onlyCell(result), { account: 'a', product: 'p', metric: 'm', at: [0, 0, 0], shape: 'block', tone });
  });
}

const EMPTY: readonly (readonly [string, CellResult])[] = [
  ['불가', { status: 'ineligible', entries: [], eligibility_rule: 'now' }],
  ['해당 없음', stated('not_applicable')],
];

for (const [name, result] of EMPTY) {
  test(`${name} 칸은 빈칸이다`, () => {
    assert.deepStrictEqual(onlyCell(result), { account: 'a', product: 'p', metric: 'm', at: [0, 0, 0], shape: 'empty' });
  });
}

test('정부안으로 정한 블록은 pending 색이다', () => {
  assert.deepStrictEqual(onlyCell(valued(RATE, 'later'), true), { account: 'a', product: 'p', metric: 'm', at: [0, 0, 0], shape: 'block', tone: 'pending' });
});

test('정부안으로 정한 비과세도 pending 색이다', () => {
  assert.deepStrictEqual(onlyCell(stated('exempt', 'later'), true), { account: 'a', product: 'p', metric: 'm', at: [0, 0, 0], shape: 'block', tone: 'pending' });
});

test('정부안으로 정한 불가 칸은 빈칸 그대로이다', () => {
  assert.deepStrictEqual(onlyCell({ status: 'ineligible', entries: [], eligibility_rule: 'later' }, true)?.shape, 'empty');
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

test('계좌는 가로, 상품은 세로, 항목은 앞뒤로 놓고 큐브의 가운데가 원점이다', () => {
  const cube = cubeOf(SMALL, () => valued(RATE));

  assert.deepStrictEqual(positions(cube), [
    ['a', 'p', 'm', -0.5, 0.5, 0.5],
    ['a', 'p', 'n', -0.5, 0.5, -0.5],
    ['a', 'q', 'm', -0.5, -0.5, 0.5],
    ['a', 'q', 'n', -0.5, -0.5, -0.5],
    ['b', 'p', 'm', 0.5, 0.5, 0.5],
    ['b', 'p', 'n', 0.5, 0.5, -0.5],
    ['b', 'q', 'm', 0.5, -0.5, 0.5],
    ['b', 'q', 'n', 0.5, -0.5, -0.5],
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
  assert.deepStrictEqual(cube.cells.find((cell) => cell.product === 'p' && cell.metric === 'm')?.at, [0, 0.5, 0.5]);
});

test('계좌를 하나도 넣지 않으면 큐브가 비어 있다', () => {
  const cube = createView(fakeSource(SMALL, () => valued(RATE))).cube({ date: DATE, accounts: [] });

  assert.deepStrictEqual(cube, { accounts: [], cells: [], labels: [] });
});

test('모든 칸이 규칙 없음인 항목은 큐브에서 빠지고 남은 항목이 다시 자리를 잡는다', () => {
  const cube = cubeOf({ ...ONE, combination: ['m', 'empty', 'n'] }, (_a, _p, metric) => (metric === 'empty' ? UNKNOWN : valued(RATE)));

  assert.deepStrictEqual(positions(cube), [
    ['a', 'p', 'm', 0, 0, 0.5],
    ['a', 'p', 'n', 0, 0, -0.5],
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

test('불가나 해당 없음뿐인 항목은 규칙이 있는 것이므로 빠지지 않는다', () => {
  const cube = cubeOf(ONE, () => stated('not_applicable'));

  assert.deepStrictEqual(cube.cells.map((cell) => cell.shape), ['empty']);
});

const PLATED: Axes = { ...SMALL, plate: ['fee', 'cap'] };

test('계좌 단위 항목은 상품 없이 큐브 아래 판에 계좌와 같은 가로 자리로 놓인다', () => {
  const cube = cubeOf(PLATED, () => valued(RATE));
  const plate = cube.cells.filter((cell) => cell.product === undefined);
  const lowest = Math.min(...cube.cells.filter((cell) => cell.product !== undefined).map((cell) => cell.at[1]));

  assert.deepStrictEqual(plate.map(({ account, metric, at: [x, , z] }) => [account, metric, x, z]), [
    ['a', 'fee', -0.5, 0.5],
    ['a', 'cap', -0.5, -0.5],
    ['b', 'fee', 0.5, 0.5],
    ['b', 'cap', 0.5, -0.5],
  ]);
  assert.ok(plate.every((cell) => cell.at[1] === plate[0]?.at[1]), '판의 칸은 한 높이에 놓인다');
  assert.ok((plate[0]?.at[1] ?? 0) <= lowest - 2, '큐브 바로 아래에 빈 줄 하나를 두고 놓인다');
});

test('조합 칸이 먼저, 판의 칸이 나중에 나온다', () => {
  const cube = cubeOf(PLATED, () => valued(RATE));

  assert.deepStrictEqual(cube.cells.map((cell) => cell.product === undefined), [...Array(8).fill(false), ...Array(4).fill(true)]);
});

test('판의 칸에도 같은 모양과 색을 쓴다', () => {
  const cube = cubeOf({ ...ONE, plate: ['fee'] }, (_a, product) => (product === undefined ? stated('exempt') : valued(RATE)));

  assert.deepStrictEqual(cube.cells.at(-1), { account: 'a', metric: 'fee', at: [0, -2, 0], shape: 'block', tone: 'exempt' });
});

test('모든 칸이 규칙 없음인 계좌 단위 항목도 큐브에서 빠진다', () => {
  const cube = cubeOf(PLATED, (_a, product, metric) => (product === undefined && metric === 'fee' ? UNKNOWN : valued(RATE)));

  assert.deepStrictEqual(cube.cells.filter((cell) => cell.product === undefined).map((cell) => [cell.metric, cell.at[2]]), [
    ['cap', 0],
    ['cap', 0],
  ]);
});

test('판의 높이는 조합 항목이 빠져도 상품의 수로 정해진다', () => {
  const cube = cubeOf({ ...ONE, products: ['p', 'q', 'r'], combination: ['m', 'gone'], plate: ['fee'] }, (_a, _p, metric) => (metric === 'gone' ? UNKNOWN : valued(RATE)));

  assert.deepStrictEqual(cube.cells.at(-1)?.at, [0, -3, 0]);
});

type Cube = ReturnType<typeof cubeOf>;
const everyLabel = (cube: Cube) => cube.labels.flatMap((run) => run.labels.map((label) => ({ ...label, axis: run.axis })));
const labelsOf = (cube: Cube, axis: 'account' | 'product' | 'metric') => everyLabel(cube).filter((label) => label.axis === axis);

test('라벨은 계좌, 상품, 조합 항목, 계좌 단위 항목의 차례로 분류의 이름을 단다', () => {
  const labels = everyLabel(cubeOf(PLATED, () => valued(RATE)));

  assert.deepStrictEqual(
    labels.map(({ axis, id, text }) => [axis, id, text]),
    [
      ['account', 'a', 'a 이름'],
      ['account', 'b', 'b 이름'],
      ['product', 'p', 'p 이름'],
      ['product', 'q', 'q 이름'],
      ['metric', 'm', 'm 이름'],
      ['metric', 'n', 'n 이름'],
      ['metric', 'fee', 'fee 이름'],
      ['metric', 'cap', 'cap 이름'],
    ],
  );
});

const ownCoordinate = (axis: 'account' | 'product' | 'metric', at: readonly [number, number, number]) => (axis === 'account' ? at[0] : axis === 'product' ? at[1] : at[2]);

test('라벨의 모든 자리는 자기 축의 좌표가 그 칸들의 좌표와 같다', () => {
  const cube = cubeOf(PLATED, () => valued(RATE));
  const members = (label: ReturnType<typeof everyLabel>[number]) =>
    cube.cells.filter((cell) => (label.axis === 'account' ? cell.account : label.axis === 'product' ? cell.product : cell.metric) === label.id);

  for (const label of everyLabel(cube)) {
    assert.ok(members(label).length > 0, `${label.id} 의 칸이 있다`);
    for (const { at } of label.places) {
      assert.ok(members(label).every((cell) => ownCoordinate(label.axis, cell.at) === ownCoordinate(label.axis, at)), `${label.id} 라벨이 자기 축에서 칸과 같은 자리이다`);
    }
  }
});

test('라벨의 모든 자리는 칸들의 바깥에 놓이고 글자는 바깥쪽으로 자란다', () => {
  const cube = cubeOf(PLATED, () => valued(RATE));
  const extent = (axis: 0 | 1 | 2) => cube.cells.map((cell) => cell.at[axis]);

  for (const { places, id } of everyLabel(cube)) {
    for (const { at, away } of places) {
      assert.equal(Math.hypot(...away), 1, `${id} 의 방향은 단위 벡터이다`);
      assert.equal(away.filter((part) => part !== 0).length, 1, `${id} 의 방향은 한 축을 따른다`);
      const axis = away.findIndex((part) => part !== 0) as 0 | 1 | 2;
      const sign = away[axis] ?? 0;
      for (const coordinate of extent(axis)) assert.ok((at[axis] - coordinate) * sign > 0, `${id} 가 칸보다 바깥쪽이다`);
    }
  }
});

test('모든 라벨은 자리를 하나 이상 가지고 자리는 서로 다르다', () => {
  const cube = cubeOf(PLATED, () => valued(RATE));

  for (const { places, id } of everyLabel(cube)) {
    assert.ok(places.length >= 1, `${id} 의 자리가 있다`);
    assert.equal(new Set(places.map(({ at }) => at.join())).size, places.length, `${id} 의 자리가 겹치지 않는다`);
  }
});

test('가장 먼저 쓸 자리는 계좌 라벨은 위, 상품과 조합 항목 라벨은 왼쪽, 판의 항목 라벨은 오른쪽으로 자란다', () => {
  const cube = cubeOf(PLATED, () => valued(RATE));
  const first = (axis: 'account' | 'product' | 'metric') => labelsOf(cube, axis).map((label) => label.places[0].away.join());

  assert.deepStrictEqual(new Set(first('account')), new Set(['0,1,0']));
  assert.deepStrictEqual(new Set(first('product')), new Set(['-1,0,0']));
  assert.deepStrictEqual(first('metric'), ['-1,0,0', '-1,0,0', '1,0,0', '1,0,0']);
});

test('판의 항목 라벨의 자리는 모두 판의 높이에 놓이고 다른 라벨은 놓이지 않는다', () => {
  const cube = cubeOf(PLATED, () => valued(RATE));
  const plateY = cube.cells.find((cell) => cell.product === undefined)?.at[1];

  assert.deepStrictEqual(
    labelsOf(cube, 'metric').map((label) => label.places.map(({ at }) => at[1] === plateY)),
    [[false, false, false, false], [false, false, false, false], [true, true], [true, true]],
  );
});

test('상품 라벨은 큐브의 네 세로 모서리에 자리 후보를 가진다', () => {
  const cube = cubeOf(PLATED, () => valued(RATE));
  const cells = cube.cells.filter((cell) => cell.product !== undefined);
  const xs = cells.map((cell) => cell.at[0]);
  const zs = cells.map((cell) => cell.at[2]);

  for (const label of labelsOf(cube, 'product')) {
    const corners = new Set(label.places.map(({ at }) => `${Math.sign(at[0] - (Math.min(...xs) + Math.max(...xs)) / 2)},${Math.sign(at[2] - (Math.min(...zs) + Math.max(...zs)) / 2)}`));
    assert.equal(label.places.length, 4);
    assert.deepStrictEqual(corners, new Set(['-1,1', '1,1', '-1,-1', '1,-1']));
  }
});

test('상품 라벨의 첫 자리는 왼쪽 앞이고 다음은 오른쪽 앞, 왼쪽 뒤, 오른쪽 뒤이다', () => {
  const cube = cubeOf(PLATED, () => valued(RATE));
  const [label] = labelsOf(cube, 'product');

  assert.deepStrictEqual(label!.places.map(({ away }) => away.join()), ['-1,0,0', '1,0,0', '-1,0,0', '1,0,0']);
  const [a, b, c, d] = label!.places.map(({ at }) => at);
  assert.ok(a![0] < 0 && a![2] > 0);
  assert.ok(b![0] > 0 && b![2] === a![2]);
  assert.ok(c![0] === a![0] && c![2] < 0);
  assert.ok(d![0] === b![0] && d![2] === c![2]);
});

test('계좌 라벨은 큐브 위의 뒤쪽 다음에 앞쪽을 자리로 가진다', () => {
  const cube = cubeOf(PLATED, () => valued(RATE));

  for (const label of labelsOf(cube, 'account')) {
    assert.equal(label.places.length, 2);
    const [back, front] = label.places.map(({ at }) => at);
    assert.ok(back![2] < 0 && front![2] > 0);
    assert.equal(back![1], front![1]);
  }
});

test('조합 항목 라벨은 왼쪽 위, 오른쪽 아래, 오른쪽 위, 왼쪽 아래의 차례로 자리를 가진다', () => {
  const cube = cubeOf(PLATED, () => valued(RATE));
  const [label] = labelsOf(cube, 'metric');

  assert.deepStrictEqual(label!.places.map(({ away }) => away.join()), ['-1,0,0', '1,0,0', '1,0,0', '-1,0,0']);
  const [a, b, c, d] = label!.places.map(({ at }) => at);
  assert.ok(a![0] < 0 && c![0] > 0 && b![0] > 0 && d![0] < 0);
  assert.ok(a![1] > b![1] && c![1] === a![1] && d![1] === b![1]);
});

test('조합 항목이 모두 빠지면 상품과 조합 항목 라벨이 없다', () => {
  const cube = cubeOf({ ...ONE, plate: ['fee'] }, (_a, product) => (product === undefined ? valued(RATE) : UNKNOWN));

  assert.deepStrictEqual(everyLabel(cube).map((label) => [label.axis, label.id]), [
    ['account', 'a'],
    ['metric', 'fee'],
  ]);
});

test('빠진 항목에는 라벨이 없다', () => {
  const cube = cubeOf({ ...ONE, combination: ['m', 'gone'] }, (_a, _p, metric) => (metric === 'gone' ? UNKNOWN : valued(RATE)));

  assert.deepStrictEqual(labelsOf(cube, 'metric').map((label) => label.id), ['m']);
});

test('한 줄의 이름표는 자리 후보의 수가 같다', () => {
  for (const run of cubeOf(PLATED, () => valued(RATE)).labels) {
    assert.equal(new Set(run.labels.map((label) => label.places.length)).size, 1, `${run.axis} 줄의 후보 수가 같다`);
  }
});

test('이름표의 줄은 계좌, 상품, 조합 항목, 판의 항목의 차례이고 이름표가 없는 줄은 없다', () => {
  assert.deepStrictEqual(cubeOf(PLATED, () => valued(RATE)).labels.map((run) => [run.axis, run.labels.map((label) => label.id)]), [
    ['account', ['a', 'b']],
    ['product', ['p', 'q']],
    ['metric', ['m', 'n']],
    ['metric', ['fee', 'cap']],
  ]);
});
