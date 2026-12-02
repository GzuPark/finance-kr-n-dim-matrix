import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatrix, createView } from '@gzupark/matrix-engine-rust/query';
import { contractCases, dataset } from './support.mjs';

const matrix = createMatrix(await dataset('tests/contract/data'));
const view = createView(matrix);

test('the situations a screen can offer are listed, a new list on every read', () => {
  const read = view.situations;

  assert.deepEqual(read, ['pension_over_threshold_separate']);
  read.length = 0;
  assert.equal(view.situations.length, 1);
});

/** The name and problems of what `run` throws, without the messages. */
function thrown(run) {
  try {
    run();
  } catch (error) {
    return { name: error.name, problems: error.problems.map(({ message, ...fields }) => fields) };
  }
  assert.fail('nothing was thrown');
}

test('every display case matches its expected result', async () => {
  const cases = await contractCases('display');

  assert.ok(cases.length > 0);
  for (const { id, query, expected } of cases) {
    const { type, ...display } = query;
    assert.deepEqual(view.display(display), expected, id);
  }
});

test('a situation a screen cannot offer is an invalid argument', () => {
  const query = { date: '2026-01-01', account: 'general', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' };

  for (const situation of ['non_annuity_withdrawal', 1]) {
    assert.deepEqual(thrown(() => view.display({ ...query, situation })), {
      name: 'QueryError',
      problems: [{ code: 'invalid_argument', key: 'situation', expected: 'SelectableSituation' }],
    });
  }
});

test('every display_table case matches its expected result', async () => {
  const cases = await contractCases('display_table');

  assert.ok(cases.length > 0);
  for (const { id, query, expected } of cases) {
    const { type, ...table } = query;
    assert.deepEqual(view.displayTable(table), expected, id);
  }
});

test('cells that are not a list are an invalid argument', () => {
  assert.deepEqual(thrown(() => view.displayTable({ date: '2026-01-01', cells: 'general' })), {
    name: 'QueryError',
    problems: [{ code: 'invalid_argument', key: 'cells', expected: 'TableCell[]' }],
  });
});

test('the first cell of the wrong shape is told by its keys', () => {
  const good = { account: 'general', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' };
  const keys = (cells) => thrown(() => view.displayTable({ date: '2026-01-01', cells })).problems.map((problem) => problem.key);

  assert.deepEqual(keys([good, null, { account: 1 }]), ['account', 'metric']);
  assert.deepEqual(keys([{ account: 'general' }]), ['metric']);
  assert.deepEqual(keys([{ account: 'general', metric: 'm', product: 1 }]), ['product']);
});

test('a situation a screen cannot offer hides the problems of the cell', () => {
  const query = { date: '2026-01-01', account: 'no_such_account', product: 'kr_stock_kospi', metric: 'sell_transaction_tax', situation: 'non_annuity_withdrawal' };

  assert.deepEqual(thrown(() => view.display(query)).problems, [{ code: 'invalid_argument', key: 'situation', expected: 'SelectableSituation' }]);
  assert.deepEqual(thrown(() => view.displayTable({ date: query.date, cells: [{ ...query, situation: undefined }], situation: query.situation })).problems, [
    { code: 'invalid_argument', key: 'situation', expected: 'SelectableSituation' },
  ]);
});

const keysOf = (table) => thrown(() => view.displayTable(table)).problems.map((problem) => problem.key);
const cellOf = { account: 'general', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' };

test('cells that are not a list are told with the other keys of the wrong type', () => {
  assert.deepEqual(keysOf({ date: '2026-01-01', cells: 'x', include_pending: 'yes', situation: 'nope' }), ['cells', 'include_pending', 'situation']);
});

test('a table without cells still checks the types of the shared keys', () => {
  assert.deepEqual(keysOf({ date: 5, cells: [] }), ['date']);
  assert.deepEqual(keysOf({ date: '2026-01-01', cells: [], include_unverified: 'no' }), ['include_unverified']);
});

test('a table checks the shape of every cell before it reads any of them', () => {
  assert.deepEqual(keysOf({ date: '2026-01-01', cells: [{ ...cellOf, account: 'no_such_account' }, { account: 1 }] }), ['account', 'metric']);
});
