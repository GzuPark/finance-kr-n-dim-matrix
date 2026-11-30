import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createView } from '../src/index.ts';
import type { CubeHeader, CubeModel, Point } from '../src/index.ts';
import { DATE, fakeSource, plateY, RATE, stated, UNKNOWN, valued } from './support/cube-source.ts';
import type { Axes } from './support/cube-source.ts';

/** Three accounts and products, four cube metrics and two plate metrics. right = 1, top = 1, front = 1.5, plate row directly under the lowest product row. */
const AXES: Axes = { accounts: ['a', 'b', 'c'], products: ['p', 'q', 'r'], combination: ['m', 'n', 'o', 'x'], plate: ['fee', 'cap'] };
const view = createView(fakeSource(AXES, () => valued(RATE)));
const front = (axis: 'account' | 'product' | 'metric', id: string, source = view): CubeModel => source.cube({ date: DATE, view: { mode: 'front', axis, id } });
const summary = (headers: readonly CubeHeader[]) => headers.map(({ axis, id, text, at, away }) => [axis, id, text, at.join(), away.join()]);

test('큐브 항목의 단면은 왼쪽에 상품, 위에 계좌의 이름이 한 칸 밖에 놓인다', () => {
  assert.deepStrictEqual(summary(front('metric', 'n').headers), [
    ['product', 'p', 'p 이름', '-2,1,3.5', '-1,0,0'],
    ['product', 'q', 'q 이름', '-2,0,3.5', '-1,0,0'],
    ['product', 'r', 'r 이름', '-2,-1,3.5', '-1,0,0'],
    ['account', 'a', 'a 이름', '-1,2,3.5', '0,1,0'],
    ['account', 'b', 'b 이름', '0,2,3.5', '0,1,0'],
    ['account', 'c', 'c 이름', '1,2,3.5', '0,1,0'],
  ]);
});

test('계좌 단위 항목의 단면은 위에 계좌의 이름만 놓인다', () => {
  assert.deepStrictEqual(summary(front('metric', 'cap').headers), [
    ['account', 'a', 'a 이름', `-1,${plateY(3) + 1},2.5`, '0,1,0'],
    ['account', 'b', 'b 이름', `0,${plateY(3) + 1},2.5`, '0,1,0'],
    ['account', 'c', 'c 이름', `1,${plateY(3) + 1},2.5`, '0,1,0'],
  ]);
});

test('계좌의 단면은 왼쪽에 상품, 위에 큐브 항목, 판의 아래에 계좌 단위 항목의 이름이 놓인다', () => {
  assert.deepStrictEqual(summary(front('account', 'c').headers), [
    ['product', 'p', 'p 이름', '-3,1,-2.5', '0,0,-1'],
    ['product', 'q', 'q 이름', '-3,0,-2.5', '0,0,-1'],
    ['product', 'r', 'r 이름', '-3,-1,-2.5', '0,0,-1'],
    ['metric', 'm', 'm 이름', '-3,2,-1.5', '0,1,0'],
    ['metric', 'n', 'n 이름', '-3,2,-0.5', '0,1,0'],
    ['metric', 'o', 'o 이름', '-3,2,0.5', '0,1,0'],
    ['metric', 'x', 'x 이름', '-3,2,1.5', '0,1,0'],
    ['metric', 'fee', 'fee 이름', `-3,${plateY(3) - 1},-0.5`, '0,-1,0'],
    ['metric', 'cap', 'cap 이름', `-3,${plateY(3) - 1},0.5`, '0,-1,0'],
  ]);
});

test('상품의 단면은 왼쪽에 항목, 위에 계좌의 이름이 놓이고 위는 큐브의 뒤쪽이다', () => {
  assert.deepStrictEqual(summary(front('product', 'q').headers), [
    ['metric', 'm', 'm 이름', '-2,3,-1.5', '-1,0,0'],
    ['metric', 'n', 'n 이름', '-2,3,-0.5', '-1,0,0'],
    ['metric', 'o', 'o 이름', '-2,3,0.5', '-1,0,0'],
    ['metric', 'x', 'x 이름', '-2,3,1.5', '-1,0,0'],
    ['account', 'a', 'a 이름', '-1,3,-2.5', '0,0,-1'],
    ['account', 'b', 'b 이름', '0,3,-2.5', '0,0,-1'],
    ['account', 'c', 'c 이름', '1,3,-2.5', '0,0,-1'],
  ]);
});

const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Point, b: Point): Point => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const INDEX = { account: 0, product: 1, metric: 2 } as const;

const VIEWS = [['metric', 'n'], ['metric', 'cap'], ['account', 'a'], ['account', 'c'], ['product', 'p'], ['product', 'r']] as const;

for (const [axis, id] of VIEWS) {
  test(`${axis} ${id} 의 이름은 자기 줄의 좌표를 따르고 단면의 바깥에 놓이며 방향은 보는 쪽에 수직인 단위 축이다`, () => {
    const cube = front(axis, id);
    const slice = cube.cells.filter((cell) => !cell.dimmed);
    const { toward, up } = cube.focus!;
    const left = cross(toward, up);
    assert.ok(cube.headers.length > 0);

    for (const header of cube.headers) {
      const own = slice.filter((cell) => cell[header.axis] === header.id);
      assert.ok(own.length > 0, `${header.id} 의 칸이 단면에 있다`);
      assert.ok(own.every((cell) => cell.at[INDEX[header.axis]] === header.at[INDEX[header.axis]]), `${header.id} 가 자기 줄의 좌표에 놓인다`);
      assert.equal(Math.hypot(...header.away), 1);
      assert.equal(header.away.filter((part) => part !== 0).length, 1);
      assert.equal(dot(header.away, toward), 0, '보는 쪽에 수직이다');
      assert.equal(dot(header.at, toward), dot(slice[0]!.at, toward), '단면과 같은 판 위에 있다');
      const edge = Math.max(...slice.map((cell) => dot(cell.at, header.away)));
      assert.equal(dot(header.at, header.away) - edge, 1, '단면의 칸에서 한 칸 밖에 있다');
      assert.ok([left, up, up.map((part) => -part)].some((side) => side.join() === header.away.join()), '왼쪽이나 위나 아래이다');
    }
    assert.equal(new Set(cube.headers.map((header) => `${header.axis}/${header.id}`)).size, cube.headers.length, '이름이 겹치지 않는다');
  });
}

test('단면의 칸이 가진 줄마다 이름이 하나씩 있다', () => {
  for (const [axis, id] of VIEWS) {
    const cube = front(axis, id);
    const slice = cube.cells.filter((cell) => !cell.dimmed);
    const lines = new Set(slice.flatMap((cell) => (['account', 'product', 'metric'] as const).filter((own) => own !== axis).flatMap((own) => (cell[own] === undefined ? [] : [`${own}/${cell[own]}`]))));
    assert.deepStrictEqual(new Set(cube.headers.map((header) => `${header.axis}/${header.id}`)), lines);
  }
});

test('이름은 분류의 이름이고 분류에 이름이 없는 일은 없다', () => {
  assert.ok(front('account', 'a').headers.every((header) => header.text === `${header.id} 이름`));
});

test('정면이 아니면 이름이 없다', () => {
  assert.deepStrictEqual(view.cube({ date: DATE }).headers, []);
  assert.deepStrictEqual(view.cube({ date: DATE, view: { mode: 'slice', axis: 'account', id: 'a' } }).headers, []);
});

test('빠진 항목의 이름은 놓이지 않는다', () => {
  const source = createView(fakeSource(AXES, (_a, _p, metric) => (metric === 'o' || metric === 'fee' ? UNKNOWN : valued(RATE))));

  assert.deepStrictEqual(
    front('account', 'a', source).headers.filter((header) => header.axis === 'metric').map((header) => header.id),
    ['m', 'n', 'x', 'cap'],
  );
});

test('판의 항목이 없으면 계좌의 단면에 아래 이름이 없다', () => {
  const plain = createView(fakeSource({ ...AXES, plate: [] }, () => valued(RATE)));

  assert.ok(front('account', 'a', plain).headers.every((header) => header.away.join() !== '0,-1,0'));
});

const plateNames = (cube: CubeModel) => cube.headers.filter((header) => header.axis === 'metric' && header.away.join() === '0,-1,0').map((header) => header.id);
const cubeNames = (cube: CubeModel) => cube.headers.filter((header) => header.away.join() !== '0,-1,0').map((header) => `${header.axis}/${header.id}`);

test('계좌 단면의 아랫줄에서 값이 비어 글자가 없는 칸에는 이름도 없다', () => {
  const source = createView(fakeSource(AXES, (account, _p, metric) => (account === 'a' && metric === 'fee' ? UNKNOWN : valued(RATE))));

  assert.deepStrictEqual(plateNames(front('account', 'a', source)), ['cap']);
  assert.deepStrictEqual(plateNames(front('account', 'b', source)), ['fee', 'cap']);
});

test('계좌 단면의 아랫줄이 모두 비면 아래 이름이 하나도 없고 위쪽 이름은 그대로이다', () => {
  const source = createView(fakeSource(AXES, (account, _p, metric) => (account === 'a' && (metric === 'fee' || metric === 'cap') ? UNKNOWN : valued(RATE))));

  assert.deepStrictEqual(plateNames(front('account', 'a', source)), []);
  assert.deepStrictEqual(cubeNames(front('account', 'a', source)), cubeNames(front('account', 'b', source)));
});

test('아랫줄 칸이 줄표로 보이면 이름이 남는다', () => {
  const source = createView(fakeSource(AXES, (account, _p, metric) => (account === 'a' && metric === 'fee' ? stated('not_applicable') : valued(RATE))));

  assert.deepStrictEqual(plateNames(front('account', 'a', source)), ['fee', 'cap']);
});

test('계좌 단위 항목의 단면에는 칸이 비어도 모든 계좌의 이름이 있다', () => {
  const source = createView(fakeSource(AXES, (account, _p, metric) => (account === 'a' && metric === 'cap' ? UNKNOWN : valued(RATE))));

  assert.deepStrictEqual(front('metric', 'cap', source).headers.filter((header) => header.axis === 'account').map((header) => header.id), ['a', 'b', 'c']);
});

test('계좌 단면의 아랫줄이 위의 칸보다 넓어도 이름은 자기 칸에서 한 칸 밖에 놓인다', () => {
  const wide = createView(fakeSource({ ...AXES, combination: ['m', 'n'], plate: ['f1', 'f2', 'f3', 'f4', 'f5'] }, () => valued(RATE)));
  const cube = front('account', 'a', wide);
  const slice = cube.cells.filter((cell) => !cell.dimmed);

  for (const header of cube.headers) {
    const part = slice.filter((cell) => (header.axis === 'product' || header.away.join() === '0,1,0' ? cell.product !== undefined : cell.product === undefined));
    const edge = Math.max(...part.map((cell) => dot(cell.at, header.away)));
    assert.equal(dot(header.at, header.away) - edge, 1, `${header.axis} ${header.id}`);
  }
});
