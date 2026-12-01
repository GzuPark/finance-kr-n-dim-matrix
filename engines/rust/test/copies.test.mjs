import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Matrix } from '@gzupark/matrix-engine-rust/query';
import { dataset } from './support.mjs';

const query = { date: '2025-12-31', account: 'general', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' };

test('changing a returned result does not change the next answer', async () => {
  const matrix = new Matrix(await dataset('tests/contract/data'));
  const first = matrix.cell(query);
  const before = structuredClone(first);

  first.status = 'unknown';
  first.entries.length = 0;

  assert.deepEqual(matrix.cell(query), before);
});

test('changing the dataset or the query after use does not change the answers', async () => {
  const input = await dataset('tests/contract/data');
  const matrix = new Matrix(input);
  const asked = { ...query };
  const before = matrix.cell(asked);

  input.rules = {};
  input.taxonomy = '{}';
  asked.account = 'nowhere';

  assert.deepEqual(matrix.cell(query), before);
});

test('changing what diff, grid, taxonomy, rule, and source return does not change the next answer', async () => {
  const input = await dataset('tests/contract/data');
  const matrix = new Matrix(input);
  const reads = {
    diff: () => matrix.diff({ from: '2025-12-31', to: '2026-01-01', account: 'general', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' }),
    grid: () => matrix.grid({ date: '2026-01-01', accounts: ['general'] }),
    taxonomy: () => matrix.taxonomy,
    rule: () => matrix.rule('kospi_stt_8c89'),
    source: () => matrix.source(JSON.parse(input.sources).sources[0].id),
  };
  for (const [name, read] of Object.entries(reads)) {
    const first = read();
    const before = structuredClone(first);

    for (const key of Object.keys(first)) first[key] = null;

    assert.deepEqual(read(), before, name);
  }
});
