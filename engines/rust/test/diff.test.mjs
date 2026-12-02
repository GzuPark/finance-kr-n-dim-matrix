import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatrix } from '@gzupark/matrix-engine-rust/query';
import { contractCases, dataset } from './support.mjs';

const matrix = createMatrix(await dataset('tests/contract/data'));

test('every diff case matches its expected result', async () => {
  const cases = await contractCases('diff');

  assert.ok(cases.length > 0);
  for (const { id, query, expected } of cases) {
    const { type, ...diff } = query;
    assert.deepEqual(matrix.diff(diff), expected, id);
  }
});

test('a diff of a day that does not exist is a QueryError naming the key', () => {
  const query = { from: '2026-02-30', to: '2026-01-01', account: 'general', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' };

  assert.throws(
    () => matrix.diff(query),
    (error) => {
      assert.equal(error.name, 'QueryError');
      assert.deepEqual(
        error.problems.map(({ message, ...fields }) => fields),
        [{ code: 'invalid_date', key: 'from', date: '2026-02-30' }],
      );
      return true;
    },
  );
});
