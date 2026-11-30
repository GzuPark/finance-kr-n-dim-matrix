import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix, createView } from '../src/index.ts';
import type { CubeModel } from '../src/index.ts';
import { readRealInput } from './support/datasets.ts';

const matrix = createMatrix(await readRealInput());
const view = createView(matrix);
const DATE = '2026-06-01';

const cubes: readonly (readonly [string, CubeModel])[] = [
  ['정부안 제외', view.cube({ date: DATE })],
  ['정부안 포함', view.cube({ date: DATE, include_pending: true })],
  ['모든 계좌', view.cube({ date: DATE, accounts: matrix.taxonomy.accounts.map(({ id }) => id) })],
];

for (const [name, cube] of cubes) {
  test(`실제 데이터의 큐브(${name})는 비어 있지 않다`, () => {
    assert.ok(cube.cells.length > 0);
    assert.ok(cube.labels.length > 0);
  });

  test(`실제 데이터의 큐브(${name})의 모든 좌표는 유한하다`, () => {
    for (const point of [...cube.cells.map((cell) => cell.at), ...cube.labels.flatMap((run) => run.labels).flatMap((label) => label.places.flatMap(({ at, away }) => [at, away]))]) {
      assert.ok(point.every(Number.isFinite), `유한하지 않은 좌표 ${point.join()}`);
    }
  });

  test(`실제 데이터의 큐브(${name})의 한 줄의 이름표는 자리 후보의 수가 같다`, () => {
    for (const run of cube.labels) {
      assert.equal(new Set(run.labels.map((label) => label.places.length)).size, 1, `${run.axis} 줄의 후보 수가 다르다`);
    }
  });

  test(`실제 데이터의 큐브(${name})는 두 칸이 같은 자리에 놓이지 않는다`, () => {
    const keys = cube.cells.map((cell) => cell.at.join());
    assert.equal(new Set(keys).size, keys.length);
  });

  test(`실제 데이터의 큐브(${name})의 라벨은 자기 축의 자리가 그 칸들과 같고 칸들의 바깥에 놓인다`, () => {
    for (const run of cube.labels) for (const label of run.labels) {
      const axis = run.axis === 'account' ? 0 : run.axis === 'product' ? 1 : 2;
      const members = cube.cells.filter((cell) => (run.axis === 'account' ? cell.account : run.axis === 'product' ? cell.product : cell.metric) === label.id);
      assert.ok(members.length > 0, `${label.id} 의 칸이 없다`);
      for (const { at, away } of label.places) {
        assert.ok(members.every((cell) => cell.at[axis] === at[axis]), `${label.id} 의 자리가 칸과 다르다`);
        const outward = away.findIndex((part) => part !== 0);
        const sign = away[outward] ?? 0;
        assert.ok(cube.cells.every((cell) => (at[outward] ?? 0) * sign - (cell.at[outward] ?? 0) * sign > 0), `${label.id} 가 칸의 바깥에 있지 않다`);
      }
    }
  });
}
