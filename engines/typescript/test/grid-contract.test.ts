import assert from 'node:assert/strict';
import test from 'node:test';
import { createMatrix } from '../src/index.ts';
import { readContractInput } from './support/datasets.ts';

const matrix = createMatrix(await readContractInput());
const taxonomy = matrix.taxonomy;
const accounts = taxonomy.accounts.map(({ id }) => id);

for (const include_pending of [false, true]) {
  for (const include_unverified of [false, true]) {
    const flags = { include_pending, include_unverified };
    test(`grid preserves direct cell semantics ${JSON.stringify(flags)}`, () => {
      const date = '2025-01-01';
      const grid = matrix.grid({ date, accounts, ...flags });
      assert.equal(grid.combination.length, accounts.length * taxonomy.products.length * taxonomy.metrics.filter(({ scope }) => scope === 'combination').length);
      assert.equal(grid.account.length, accounts.length * taxonomy.metrics.filter(({ scope }) => scope === 'account').length);
      for (const { result, ...coordinate } of [...grid.combination, ...grid.account]) {
        assert.deepEqual(result, matrix.cell({ date, ...coordinate, ...flags }));
      }
    });
    for (const [from, to] of [['2024-01-01', '2025-01-01'], ['2025-01-01', '2024-01-01'], ['2025-01-01', '2025-01-01']] satisfies [string, string][]) {
      test(`diffGrid preserves every direct diff ${from} to ${to} ${JSON.stringify(flags)}`, () => {
        const grid = matrix.diffGrid({ from, to, accounts, ...flags });
        assert.equal(grid.combination.length, accounts.length * taxonomy.products.length * taxonomy.metrics.filter(({ scope }) => scope === 'combination').length);
        assert.equal(grid.account.length, accounts.length * taxonomy.metrics.filter(({ scope }) => scope === 'account').length);
        for (const { result, ...coordinate } of [...grid.combination, ...grid.account]) {
          assert.deepEqual(result, matrix.diff({ from, to, ...coordinate, ...flags }));
        }
      });
    }
  }
}
