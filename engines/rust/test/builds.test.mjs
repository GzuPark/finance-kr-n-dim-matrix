import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as full from '@gzupark/matrix-engine-rust';
import * as query from '@gzupark/matrix-engine-rust/query';

test('the main entry has the engine and the queries', () => {
  assert.equal(typeof full.Engine, 'function');
  assert.equal(typeof full.Matrix, 'function');
});

test('the query entry has the queries and no engine', () => {
  assert.equal(query.Engine, undefined);
  assert.equal(typeof query.Matrix, 'function');
});
