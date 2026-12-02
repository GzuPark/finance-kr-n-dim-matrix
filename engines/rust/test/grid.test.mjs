import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatrix } from '@gzupark/matrix-engine-rust/query';
import { dataset } from './support.mjs';

const matrix = createMatrix(await dataset('tests/contract/data'));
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

test('every cell of the whole grid is what cell answers for it', () => {
  const grid = matrix.grid({ date });

  assert.ok(grid.combination.length > 0);
  assert.ok(grid.account.length > 0);
  for (const { account, product, metric, result } of grid.combination) {
    assert.deepEqual(result, matrix.cell({ date, account, product, metric }), `${account} ${product} ${metric}`);
  }
  for (const { account, metric, result } of grid.account) {
    assert.deepEqual(result, matrix.cell({ date, account, metric }), `${account} ${metric}`);
  }
});

test('a product slice keeps only the cells of that product and no account metric', () => {
  const { combination } = matrix.grid({ date });
  const product = combination[0].product;

  const grid = matrix.grid({ date, slice: { axis: 'product', id: product } });

  assert.ok(grid.combination.length > 0);
  assert.ok(grid.combination.every((cell) => cell.product === product));
  assert.deepEqual(grid.account, []);
});

test('the accounts given are put in', () => {
  const grid = matrix.grid({ date, accounts: ['general'] });

  assert.deepEqual(grid.accounts, ['general']);
  assert.ok(grid.combination.every((cell) => cell.account === 'general'));
});

test('a slice of an ID the taxonomy lacks is a QueryError', () => {
  assert.deepEqual(thrown(() => matrix.grid({ date, slice: { axis: 'metric', id: 'nowhere' } })), {
    name: 'QueryError',
    problems: [{ code: 'unknown_id', kind: 'metric', id: 'nowhere' }],
  });
});

test('a slice or accounts of the wrong shape is an invalid argument', () => {
  for (const [key, given, expected] of [
    ['slice', { axis: 'row', id: 'x' }, 'GridSlice'],
    ['slice', 'product', 'GridSlice'],
    ['accounts', 'general', 'string[]'],
  ]) {
    assert.deepEqual(thrown(() => matrix.grid({ date, [key]: given })), {
      name: 'QueryError',
      problems: [{ code: 'invalid_argument', key, expected }],
    });
  }
});

test('the problems of a grid query come in the order date, flags, slice, accounts', () => {
  const query = { date: 1, include_pending: 'yes', include_unverified: 'no', slice: 'product', accounts: 'general' };

  assert.deepEqual(
    thrown(() => matrix.grid(query)).problems.map((problem) => problem.key),
    ['date', 'include_pending', 'include_unverified', 'slice', 'accounts'],
  );
});

test('a key of the wrong type hides the problems of the IDs, so only shape problems are told', () => {
  assert.deepEqual(thrown(() => matrix.grid({ date, include_pending: 'yes', slice: { axis: 'metric', id: 'missing' }, accounts: ['missing'] })), {
    name: 'QueryError',
    problems: [{ code: 'invalid_argument', key: 'include_pending', expected: 'boolean' }],
  });
});
