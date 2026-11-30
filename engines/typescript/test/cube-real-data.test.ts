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

  test(`실제 데이터의 큐브(${name})의 모든 축의 후보는 유한하고 블록들의 바깥에 놓인다`, () => {
    assert.ok(cube.axes.length > 0);
    for (const { text, edges } of cube.axes) {
      for (const { from, to, away } of edges) {
        assert.ok([...from, ...to, ...away].every(Number.isFinite), `${text} 의 좌표가 유한하지 않다`);
        const outward = away.findIndex((part) => part !== 0);
        const sign = away[outward] ?? 0;
        assert.ok(blocksOf(cube).every((cell) => (from[outward]! - cell.at[outward]!) * sign > 0), `${text} 가 블록의 바깥에 있지 않다`);
      }
    }
  });
}

const AXIS_DISTANCE = 0.7;

test('실제 데이터의 큐브는 모든 축의 선이 보이는 블록의 가장자리에 붙어 있다', () => {
  const cube = view.cube({ date: '2026-11-30' });
  const blocks = blocksOf(cube);
  assert.ok(blocks.length > 0);

  for (const { text, edges } of cube.axes) {
    for (const { from, to } of edges) {
      const own = [0, 1, 2].find((index) => from[index] !== to[index])!;
      for (const other of [0, 1, 2].filter((index) => index !== own)) {
        const centres = blocks.map((block) => block.at[other]!);
        const [low, high] = [Math.min(...centres), Math.max(...centres)];
        const gap = from[other]! < low ? low - from[other]! : from[other]! > high ? from[other]! - high : 0;
        const onEdge = from[other] === low || from[other] === high;
        assert.ok(Math.abs(gap - AXIS_DISTANCE) < 1e-9 || (gap === 0 && onEdge), `${text} 선이 ${other}축에서 블록 가장자리에 붙지 않았다 (${from[other]}, 블록 ${low}~${high})`);
      }
      const centres = blocks.map((block) => block.at[own]!);
      assert.deepStrictEqual([from[own]!, to[own]!].sort((a, b) => a - b), [Math.min(...centres) - 0.5, Math.max(...centres) + 0.5], `${text} 선이 블록의 줄을 덮는다`);
    }
  }
});
