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

test('each cell of a diff grid is the diff of that cell between the two dates, as in the TypeScript engine', async () => {
  const matrix = createMatrix(await dataset('tests/contract/data'));
  const from = '2020-01-01';
  const to = '2026-01-01';
  const grid = matrix.diffGrid({ from, to });

  assert.ok(grid.accounts.length > 0);
  assert.ok(grid.combination.length > 0);
  for (const { account, product, metric, result } of grid.combination) {
    assert.deepEqual(result, matrix.diff({ from, to, account, product, metric }));
  }
  for (const { account, metric, result } of grid.account) {
    assert.deepEqual(result, matrix.diff({ from, to, account, metric }));
  }
});

test('a diff grid of a slice and of given accounts keeps only those', async () => {
  const matrix = createMatrix(await dataset('tests/contract/data'));
  const [account] = matrix.taxonomy.accounts;
  const grid = matrix.diffGrid({ from: '2020-01-01', to: '2026-01-01', accounts: [account.id], slice: { axis: 'metric', id: 'sample_fee' } });

  assert.deepEqual(grid.accounts, [account.id]);
  assert.ok(grid.combination.every((cell) => cell.metric === 'sample_fee' && cell.account === account.id));
});

test('a diff grid names each date it cannot read by its key', async () => {
  const matrix = createMatrix(await dataset('tests/contract/data'));

  try {
    matrix.diffGrid({ from: 'soon', to: 'later' });
    assert.fail('the dates were read');
  } catch (error) {
    assert.equal(error.name, 'QueryError');
    assert.deepEqual(
      error.problems.map(({ code, key }) => ({ code, key })),
      [
        { code: 'invalid_date', key: 'from' },
        { code: 'invalid_date', key: 'to' },
      ],
    );
  }
});
