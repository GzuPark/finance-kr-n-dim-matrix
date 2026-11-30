import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix, createView } from '../src/index.ts';
import { ineligible, rule, smallInput } from './support/small-input.ts';

const DATE = '2026-06-01';

/** Account a × product p is untradable. fee has its own rule there and nowhere else; idle has no rule at all. */
const view = createView(
  createMatrix(
    smallInput([ineligible({ id: 'blocked' }), rule({ id: 'own' })], {
      products: [{ id: 'q', name: 'Q', kind: 'stock', listing: 'kr' }],
      metrics: [{ id: 'idle', name: 'I', scope: 'combination' }],
    }),
  ),
);
const cube = view.cube({ date: DATE });
const metricsOf = (cells: readonly { readonly metric: string }[]) => [...new Set(cells.map((cell) => cell.metric))];

test('거래 불가에 가린 자기 규칙이 있는 항목은 큐브에 남는다', () => {
  assert.ok(metricsOf(cube.cells).includes('fee'));
});

test('거래 불가에 가린 자기 규칙이 있는 항목은 고를 수 있다', () => {
  assert.ok(cube.sliceable.metric.includes('fee'));
});

test('거래 불가에 가린 자기 규칙이 있는 항목으로 자른 표는 그 칸을 불가로 보인다', () => {
  const table = view.slice({ date: DATE, axis: 'metric', id: 'fee' }).combination!;

  assert.deepStrictEqual(table.cells.map((row) => row.map((cell) => cell.text)), [['불가'], ['']]);
});

test('규칙 없이 물려받은 불가뿐인 항목은 큐브에서 빠진다', () => {
  assert.ok(!metricsOf(cube.cells).includes('idle'));
});
