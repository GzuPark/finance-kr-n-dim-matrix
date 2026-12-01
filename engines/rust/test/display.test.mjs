import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Matrix } from '@gzupark/matrix-engine-rust/query';
import { dataset } from './support.mjs';

const matrix = new Matrix(await dataset('tests/contract/data'));

test('the situations a screen can offer are listed, a new list on every read', () => {
  const read = matrix.situations;

  assert.deepEqual(read, ['pension_over_threshold_separate']);
  read.length = 0;
  assert.equal(matrix.situations.length, 1);
});
