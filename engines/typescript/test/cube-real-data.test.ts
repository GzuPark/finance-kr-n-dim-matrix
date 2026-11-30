import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix, createView } from '../src/index.ts';
import type { CubeModel } from '../src/index.ts';
import { readRealInput } from './support/datasets.ts';

const matrix = createMatrix(await readRealInput());
const view = createView(matrix);
const DATE = '2026-06-01';

const blocksOf = (cube: CubeModel) => cube.cells.filter((cell) => cell.shape === 'block');

const cubes: readonly (readonly [string, CubeModel])[] = [
  ['정부안 제외', view.cube({ date: DATE })],
  ['정부안 포함', view.cube({ date: DATE, include_pending: true })],
  ['모든 계좌', view.cube({ date: DATE, accounts: matrix.taxonomy.accounts.map(({ id }) => id) })],
];

for (const [name, cube] of cubes) {
  test(`실제 데이터의 큐브(${name})는 비어 있지 않다`, () => {
    assert.ok(cube.cells.length > 0);
  });

  test(`실제 데이터의 큐브(${name})의 모든 좌표는 유한하다`, () => {
    for (const point of cube.cells.map((cell) => cell.at)) {
      assert.ok(point.every(Number.isFinite), `유한하지 않은 좌표 ${point.join()}`);
    }
  });

  test(`실제 데이터의 큐브(${name})는 두 칸이 같은 자리에 놓이지 않는다`, () => {
    const keys = cube.cells.map((cell) => cell.at.join());
    assert.equal(new Set(keys).size, keys.length);
  });

  test(`실제 데이터의 큐브(${name})의 틀은 유한하다`, () => {
    const { frame } = cube;
    assert.ok(frame !== undefined);
    assert.ok([...frame.min, ...frame.max].every(Number.isFinite));
  });

  test(`실제 데이터의 큐브(${name})의 틀은 모든 블록을 감싼다`, () => {
    const { frame } = cube;
    assert.ok(frame !== undefined);
    for (const block of blocksOf(cube)) {
      assert.ok(block.at.every((value, axis) => value > frame.min[axis]! && value < frame.max[axis]!), `${block.account}/${block.product}/${block.metric}`);
    }
  });
}

test('실제 데이터의 큐브는 틀이 보이는 블록의 가장자리에서 여백만큼 떨어져 있다', () => {
  const cube = view.cube({ date: '2026-11-30' });
  const { frame } = cube;
  const blocks = blocksOf(cube);
  assert.ok(frame !== undefined && blocks.length > 0);

  for (const axis of [0, 1, 2] as const) {
    const centres = blocks.map((block) => block.at[axis]);
    assert.ok(Math.abs(Math.min(...centres) - frame.min[axis] - 0.6) < 1e-9, `${axis}축 아래쪽`);
    assert.ok(Math.abs(frame.max[axis] - Math.max(...centres) - 0.6) < 1e-9, `${axis}축 위쪽`);
  }
});
