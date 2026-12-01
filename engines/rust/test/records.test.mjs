import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Matrix } from '@gzupark/matrix-engine-rust/query';
import { dataset } from './support.mjs';

const input = await dataset('tests/contract/data');
const matrix = new Matrix(input);
const recorded = JSON.parse(input.taxonomy);

test('the taxonomy lists every member in file order by ID and name, and each metric with its scope', () => {
  const member = ({ id, name }) => ({ id, name });

  assert.deepEqual(matrix.taxonomy, {
    accounts: recorded.accounts.map(member),
    products: recorded.products.map(member),
    metrics: recorded.metrics.map(({ id, name, scope }) => ({ id, name, scope })),
    components: recorded.components.map(member),
  });
});

test('the taxonomy is a new object on every read', () => {
  const read = matrix.taxonomy;

  read.accounts.length = 0;

  assert.ok(matrix.taxonomy.accounts.length > 0);
});
