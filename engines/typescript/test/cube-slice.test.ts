import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createView, QueryError } from '../src/index.ts';
import type { CubeCell, CubeModel, CubeView } from '../src/index.ts';
import { DATE, fakeSource, plateY, RATE, UNKNOWN, valued } from './support/cube-source.ts';
import type { Axes } from './support/cube-source.ts';

/** Three accounts, products and cube metrics, and two plate metrics, so that no count equals another. */
const AXES: Axes = { accounts: ['a', 'b', 'c'], products: ['p', 'q', 'r'], combination: ['m', 'n', 'o', 'x'], plate: ['fee', 'cap'] };
// right = 1, top = 1, front = 1.5, plate metrics = 2
const view = createView(fakeSource(AXES, () => valued(RATE)));
const cubeOf = (shown: CubeView, accounts?: readonly string[]): CubeModel => view.cube({ date: DATE, view: shown, ...(accounts && { accounts }) });
const full = cubeOf({ mode: 'full' });

const key = (cell: CubeCell) => `${cell.account}/${cell.product ?? '-'}/${cell.metric}`;
const byKey = (cube: CubeModel) => new Map(cube.cells.map((cell) => [key(cell), cell]));
const home = byKey(full);

/** Which cells are pulled out, and where they went. Every cell that is not pulled out stays where it was. */
function pulled(cube: CubeModel) {
  const out = cube.cells.filter((cell) => !cell.dimmed);
  for (const cell of cube.cells.filter((candidate) => candidate.dimmed)) assert.deepStrictEqual(cell.at, home.get(key(cell))?.at, `${key(cell)} 은 제자리이다`);
  return out;
}

const MODES = ['slice', 'front'] as const;

for (const mode of MODES) {
  test(`${mode}: 큐브 항목의 단면은 앞으로 빠지고 판은 없다`, () => {
    const out = pulled(cubeOf({ mode, axis: 'metric', id: 'n' }));

    assert.deepStrictEqual(out.map(key), ['a/p/n', 'a/q/n', 'a/r/n', 'b/p/n', 'b/q/n', 'b/r/n', 'c/p/n', 'c/q/n', 'c/r/n']);
    assert.ok(out.every((cell) => cell.at[2] === 3.5), '맨 앞 줄보다 두 칸 앞이다');
    assert.deepStrictEqual(out.map((cell) => [cell.at[0], cell.at[1]]), full.cells.filter((cell) => cell.metric === 'n').map((cell) => [cell.at[0], cell.at[1]]));
    assert.ok(cubeOf({ mode, axis: 'metric', id: 'n' }).cells.every((cell) => cell.product !== undefined), '판의 칸이 없다');
  });

  test(`${mode}: 계좌 단위 항목의 단면은 판의 줄이 판의 앞으로 두 칸 빠진다`, () => {
    const cube = cubeOf({ mode, axis: 'metric', id: 'cap' });
    const out = pulled(cube);

    assert.deepStrictEqual(out.map(key), ['a/-/cap', 'b/-/cap', 'c/-/cap']);
    assert.ok(out.every((cell) => cell.at[2] === 2.5 && cell.at[1] === plateY(3)), '판 항목의 앞줄보다 두 칸 앞이고 높이는 판의 높이이다');
    assert.ok(cube.cells.filter((cell) => cell.product !== undefined).every((cell) => cell.dimmed));
  });

  test(`${mode}: 계좌의 단면은 그 계좌의 큐브 칸과 판의 칸이 함께 왼쪽으로 빠진다`, () => {
    const out = pulled(cubeOf({ mode, axis: 'account', id: 'c' }));

    assert.deepStrictEqual(new Set(out.map((cell) => cell.account)), new Set(['c']));
    assert.equal(out.length, 3 * 4 + 2);
    assert.ok(out.some((cell) => cell.product === undefined), '판의 칸이 따라온다');
    assert.ok(out.every((cell) => cell.at[0] === -3), '맨 왼쪽 계좌보다 두 칸 왼쪽이다');
    for (const cell of out.filter((candidate) => candidate.product !== undefined)) assert.deepStrictEqual([cell.at[1], cell.at[2]], [home.get(key(cell))?.at[1], home.get(key(cell))?.at[2]]);
  });

  test(`${mode}: 상품의 단면은 위로 빠지고 판은 없다`, () => {
    const cube = cubeOf({ mode, axis: 'product', id: 'q' });
    const out = pulled(cube);

    assert.deepStrictEqual(new Set(out.map((cell) => cell.product)), new Set(['q']));
    assert.equal(out.length, 3 * 4);
    assert.ok(out.every((cell) => cell.at[1] === 3), '맨 위 상품보다 두 칸 위이다');
    assert.ok(cube.cells.every((cell) => cell.product !== undefined), '판의 칸이 없다');
  });
}

test('단면과 정면은 같은 자리에 칸을 놓는다', () => {
  for (const [axis, id] of [['metric', 'o'], ['metric', 'fee'], ['account', 'b'], ['product', 'r']] as const) {
    assert.deepStrictEqual(
      cubeOf({ mode: 'front', axis, id }).cells.map(({ at, dimmed }) => [at, dimmed]),
      cubeOf({ mode: 'slice', axis, id }).cells.map(({ at, dimmed }) => [at, dimmed]),
    );
  }
});

test('모델은 받은 보기를 그대로 담는다', () => {
  assert.deepStrictEqual(cubeOf({ mode: 'slice', axis: 'product', id: 'p' }).view, { mode: 'slice', axis: 'product', id: 'p' });
  assert.deepStrictEqual(cubeOf({ mode: 'front', axis: 'account', id: 'a' }).view, { mode: 'front', axis: 'account', id: 'a' });
});

test('정면 보기에서는 축의 제목이 없고 단면 보기에서는 그대로 있다', () => {
  assert.deepStrictEqual(cubeOf({ mode: 'front', axis: 'account', id: 'a' }).axes, []);
  assert.deepStrictEqual(cubeOf({ mode: 'slice', axis: 'account', id: 'a' }).axes, full.axes);
});

test('칸의 모양과 색은 보기와 상관없다', () => {
  const shown = cubeOf({ mode: 'slice', axis: 'account', id: 'a' });

  const shapes = (cube: CubeModel) => cube.cells.filter((cell) => cell.product !== undefined).map(({ account, product, metric, shape }) => [account, product, metric, shape]);

  assert.deepStrictEqual(shapes(shown), shapes(full));
});

test('넣은 계좌만 큐브에 있고 단면은 그 가운데 하나이다', () => {
  const cube = cubeOf({ mode: 'slice', axis: 'account', id: 'b' }, ['b', 'c']);

  assert.deepStrictEqual(cube.accounts, ['b', 'c']);
  assert.deepStrictEqual(new Set(cube.cells.filter((cell) => !cell.dimmed).map((cell) => cell.account)), new Set(['b']));
  assert.ok(cube.cells.filter((cell) => !cell.dimmed).every((cell) => cell.at[0] === -2.5), '두 계좌의 맨 왼쪽은 -0.5이고 두 칸 왼쪽이다');
});

const problemsOf = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    assert.ok(error instanceof QueryError, 'QueryError 가 아닌 것이 던져짐');
    return error.problems.map((problem) => ({ code: problem.code, ...('kind' in problem && { kind: problem.kind, id: problem.id }), ...('axis' in problem && { axis: problem.axis, id: problem.id }) }));
  }
  return assert.fail('던져지지 않음');
};

const UNKNOWN_ID: readonly (readonly [string, CubeView])[] = [
  ['분류에 없는 계좌', { mode: 'slice', axis: 'account', id: 'nope' }],
  ['분류에 없는 상품', { mode: 'front', axis: 'product', id: 'nope' }],
  ['분류에 없는 항목', { mode: 'slice', axis: 'metric', id: 'nope' }],
];

for (const [name, shown] of UNKNOWN_ID) {
  test(`${name}을 가리키면 not_in_cube 이다`, () => {
    assert.deepStrictEqual(problemsOf(() => cubeOf(shown)), [{ code: 'not_in_cube', axis: shown.mode === 'full' ? '' : shown.axis, id: 'nope' }]);
  });
}

test('큐브에 넣지 않은 계좌를 가리키면 not_in_cube 이다', () => {
  assert.deepStrictEqual(problemsOf(() => cubeOf({ mode: 'slice', axis: 'account', id: 'a' }, ['b'])), [{ code: 'not_in_cube', axis: 'account', id: 'a' }]);
});

test('규칙이 없어 큐브에서 빠진 항목을 가리키면 not_in_cube 이다', () => {
  const source = fakeSource(AXES, (_account, _product, metric) => (metric === 'x' || metric === 'cap' ? UNKNOWN : valued(RATE)));

  for (const id of ['x', 'cap']) {
    assert.deepStrictEqual(problemsOf(() => createView(source).cube({ date: DATE, view: { mode: 'front', axis: 'metric', id } })), [{ code: 'not_in_cube', axis: 'metric', id }]);
  }
});

test('계좌를 하나도 넣지 않으면 어느 단면도 큐브에 없다', () => {
  assert.deepStrictEqual(problemsOf(() => cubeOf({ mode: 'slice', axis: 'product', id: 'p' }, [])), [{ code: 'not_in_cube', axis: 'product', id: 'p' }]);
});

test('빠진 항목이 있어도 남은 항목의 자리를 기준으로 빠진다', () => {
  const source = fakeSource(AXES, (_account, _product, metric) => (metric === 'x' ? UNKNOWN : valued(RATE)));
  const out = createView(source).cube({ date: DATE, view: { mode: 'slice', axis: 'metric', id: 'o' } }).cells.filter((cell) => !cell.dimmed);

  assert.ok(out.every((cell) => cell.at[2] === 3), '남은 항목 셋의 맨 앞 줄은 1이고 두 칸 앞이다');
});
