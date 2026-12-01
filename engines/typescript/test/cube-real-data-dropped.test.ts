import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix, createView, QueryError } from '../src/index.ts';
import { readRealInput } from './support/datasets.ts';

const matrix = createMatrix(await readRealInput());
const view = createView(matrix);
const DATE = '2026-11-30';

const grid = matrix.grid({ date: DATE });
const cells = [...grid.combination, ...grid.account];
/** The metrics no rule of their own answers on this day. As data is collected this may become empty. */
const ownRule = ({ result, ...at }: (typeof cells)[number]) => result.status === 'resolved' || (result.status === 'ineligible' && matrix.ruled({ date: DATE, ...at }));
const idle = new Set(cells.map((cell) => cell.metric).filter((metric) => !cells.some((cell) => cell.metric === metric && ownRule(cell))));
const cube = view.cube({ date: DATE });

test(`실제 데이터의 ${DATE} 큐브에는 규칙 없는 칸과 거래 불가를 물려받은 칸뿐인 항목의 칸이 없다`, () => {
  assert.deepStrictEqual([...new Set(cube.cells.map((cell) => cell.metric).filter((metric) => idle.has(metric)))], []);
});

test(`실제 데이터의 ${DATE} 큐브에서 규칙 없는 칸과 거래 불가를 물려받은 칸뿐인 항목은 고를 수 없다`, () => {
  assert.deepStrictEqual(cube.sliceable.metric.filter((metric) => idle.has(metric)), []);
});

test(`실제 데이터의 ${DATE} 단면의 행과 열에는 규칙 없는 칸과 거래 불가를 물려받은 칸뿐인 항목이 없다`, () => {
  for (const axis of ['account', 'product', 'metric'] as const) {
    for (const id of cube.sliceable[axis]) {
      const slice = view.slice({ date: DATE, axis, id });
      for (const table of [slice.combination, slice.account]) {
        if (table === undefined) continue;
        const metrics = [table.rowAxis === 'metric' ? table.rows : [], table.columnAxis === 'metric' ? table.columns : []].flat().map((member) => member.id);
        assert.deepStrictEqual(metrics.filter((metric) => idle.has(metric)), [], `${axis} ${id} 단면`);
      }
    }
  }
});

test(`실제 데이터의 ${DATE} 에서 규칙 없는 칸과 거래 불가를 물려받은 칸뿐인 항목으로 자르면 not_in_cube 이다`, () => {
  for (const id of idle) {
    assert.throws(() => view.slice({ date: DATE, axis: 'metric', id }), (error) => error instanceof QueryError && error.problems.some((problem) => problem.code === 'not_in_cube'), id);
  }
});
