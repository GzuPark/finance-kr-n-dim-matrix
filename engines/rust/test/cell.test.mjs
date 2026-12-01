import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Matrix } from '@gzupark/matrix-engine-rust/query';
import { contractCases, dataset } from './support.mjs';

test('every cell case matches its expected result', async () => {
  const matrix = new Matrix(await dataset('tests/contract/data'));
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
  for (const text of Object.values(input.rules)) {
    for (const rule of JSON.parse(text).rules) {
      if (rule.value) recorded.set(rule.id, Object.keys(rule.value));
    }
  }
  const matrix = new Matrix(input);
  const { query } = (await contractCases('cell'))[0];
  const { type, ...cell } = query;
  const entries = matrix.cell(cell).entries.filter((entry) => entry.value);

  assert.ok(entries.length > 0);
  for (const entry of entries) {
    assert.deepEqual(Object.keys(entry.value), recorded.get(entry.rule_id), entry.rule_id);
  }
});
