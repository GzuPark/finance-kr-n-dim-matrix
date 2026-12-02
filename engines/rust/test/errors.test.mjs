import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatrix } from '@gzupark/matrix-engine-rust/query';
import { dataset } from './support.mjs';

/** What `run` throws. */
function thrown(run) {
  try {
    run();
  } catch (error) {
    return error;
  }
  assert.fail('nothing was thrown');
}

const valid = await dataset('tests/contract/data');

test('data that cannot be merged throws an Error named DataError', () => {
  const error = thrown(() => createMatrix({ ...valid, taxonomy: '{' }));

  assert.ok(error instanceof Error);
  assert.equal(error.name, 'DataError');
  assert.equal(typeof error.stack, 'string');
});

test('a DataError lists every problem with its code and message', () => {
  const error = thrown(() => createMatrix({ ...valid, taxonomy: '{', sources: '[' }));

  assert.deepEqual(
    error.problems.map(({ code, origin }) => ({ code, origin })),
    [
      { code: 'malformed_file', origin: { input: 'taxonomy' } },
      { code: 'malformed_file', origin: { input: 'sources' } },
    ],
  );
  assert.ok(error.problems.every((problem) => typeof problem.message === 'string' && problem.message !== ''));
  assert.equal(error.message, error.problems.map((problem) => problem.message).join('\n'));
});

test('a query the caller can fix throws an Error named QueryError', () => {
  const matrix = createMatrix(valid);
  const error = thrown(() => matrix.cell({ date: '2026-01-01', account: 'nowhere', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' }));

  assert.ok(error instanceof Error);
  assert.equal(error.name, 'QueryError');
  assert.equal(typeof error.stack, 'string');
});

test('a QueryError lists every problem with its code and fields', () => {
  const matrix = createMatrix(valid);
  const error = thrown(() => matrix.cell({ date: '2026-02-30', account: 'nowhere', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' }));

  assert.deepEqual(error.problems, [
    { code: 'invalid_date', key: 'date', date: '2026-02-30', message: 'date "2026-02-30" is not a calendar day in YYYY-MM-DD' },
    { code: 'unknown_id', kind: 'account', id: 'nowhere', message: 'account "nowhere" does not exist' },
  ]);
});
