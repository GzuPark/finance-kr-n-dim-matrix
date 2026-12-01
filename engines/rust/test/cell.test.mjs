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
