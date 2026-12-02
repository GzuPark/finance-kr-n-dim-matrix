import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatrix, createView } from '@gzupark/matrix-engine-rust/query';
import { dataset } from './support.mjs';

const matrix = createMatrix(await dataset('tests/contract/data'));
const view = createView(matrix);
const date = '2026-01-01';

/** The name and problems of what `run` throws, without the messages. */
function thrown(run) {
  try {
    run();
  } catch (error) {
    return { name: error.name, problems: error.problems.map(({ message, ...fields }) => fields) };
  }
  assert.fail('nothing was thrown');
}

test('each cell of a product slice shows what display shows for that cell', () => {
  const product = matrix.grid({ date }).combination[0].product;

  const slice = view.slice({ date, axis: 'product', id: product });

  assert.equal(slice.axis, 'product');
  assert.equal(slice.id, product);
  const { rows, columns, cells } = slice.combination;
  assert.ok(rows.length > 0 && columns.length > 0);
  rows.forEach((row, r) =>
    columns.forEach((column, c) => {
      const { kind, text } = view.display({ date, account: column.id, product, metric: row.id });
      assert.deepEqual({ kind: cells[r][c].kind, text: cells[r][c].text }, { kind, text }, `${row.id} ${column.id}`);
    }),
  );
});

test('the slice values are read in the chosen situation', () => {
  const query = { date, axis: 'metric', id: 'sample_situation' };

  assert.notDeepEqual(view.slice({ ...query, situation: 'pension_over_threshold_separate' }), view.slice(query));
});

test('the slice values are of the accounts given', () => {
  const slice = view.slice({ date, accounts: ['general'], axis: 'metric', id: 'sell_transaction_tax' });

  assert.deepEqual(
    slice.combination.columns.map((column) => column.id),
    ['general'],
  );
});

test('an axis that is not one of the three is one invalid argument', () => {
  for (const axis of ['row', 1, undefined]) {
    assert.deepEqual(thrown(() => view.slice({ date, axis, id: 'x' })), {
      name: 'QueryError',
      problems: [{ code: 'invalid_argument', key: 'axis', expected: 'Axis' }],
    });
  }
});

test('an ID the taxonomy lacks is not in the cube', () => {
  assert.deepEqual(thrown(() => view.slice({ date, axis: 'product', id: 'gold' })), {
    name: 'QueryError',
    problems: [{ code: 'not_in_cube', axis: 'product', id: 'gold' }],
  });
});

test('the axis, the id, and the situation of the wrong type are told, and the date is not checked', () => {
  assert.deepEqual(thrown(() => view.slice({ date: 'not-a-date', axis: 'x', id: 1, situation: 'nope' })).problems, [
    { code: 'invalid_argument', key: 'axis', expected: 'Axis' },
    { code: 'invalid_argument', key: 'id', expected: 'string' },
    { code: 'invalid_argument', key: 'situation', expected: 'SelectableSituation' },
  ]);
});
