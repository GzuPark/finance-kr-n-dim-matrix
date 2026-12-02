import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatrix } from '@gzupark/matrix-engine-rust/query';
import { contractCases, dataset } from './support.mjs';

test('every cell case matches its expected result', async () => {
  const matrix = createMatrix(await dataset('tests/contract/data'));
  const cases = await contractCases('cell');

  assert.ok(cases.length > 0);
  for (const { id, query, expected } of cases) {
    const { type, ...cell } = query;
    assert.deepEqual(matrix.cell(cell), expected, id);
  }
});

test('the keys of a value keep the order the rule file records', async () => {
  const input = await dataset('tests/contract/data');
  const recorded = new Map();
  for (const file of Object.values(input.rules)) {
    for (const rule of file.rules) {
      if (rule.value) recorded.set(rule.id, Object.keys(rule.value));
    }
  }
  const matrix = createMatrix(input);
  const { query } = (await contractCases('cell'))[0];
  const { type, ...cell } = query;
  const entries = matrix.cell(cell).entries.filter((entry) => entry.value);

  assert.ok(entries.length > 0);
  for (const entry of entries) {
    assert.deepEqual(Object.keys(entry.value), recorded.get(entry.rule_id), entry.rule_id);
  }
});

test('ruled is true for a cell its metric has a rule for and false for a cell without one, as in the TypeScript engine', async () => {
  const matrix = createMatrix(await dataset('tests/contract/data'));
  const { combination, account } = matrix.grid({ date: '2026-01-01' });
  const cells = [...combination, ...account].filter(({ result }) => result.status !== 'ineligible');

  assert.ok(cells.some(({ result }) => result.status === 'resolved'));
  assert.ok(cells.some(({ result }) => result.status === 'unknown'));
  for (const { account, product, metric, result } of cells) {
    assert.equal(matrix.ruled({ date: '2026-01-01', account, product, metric }), result.status === 'resolved', `${account} ${product} ${metric}`);
  }
});

test('ruled throws for a query cell would throw for', async () => {
  const matrix = createMatrix(await dataset('tests/contract/data'));
  const query = { date: '2026-01-01', account: 'nowhere', metric: 'sample_limit' };

  const problems = (run) => {
    try {
      run();
    } catch (error) {
      return error.problems;
    }
    assert.fail('nothing was thrown');
  };
  assert.deepEqual(problems(() => matrix.ruled(query)), problems(() => matrix.cell(query)));
});
