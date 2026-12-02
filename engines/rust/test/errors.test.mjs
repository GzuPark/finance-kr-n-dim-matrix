import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatrix, DataError, QueryError } from '@gzupark/matrix-engine-rust/query';
import * as full from '@gzupark/matrix-engine-rust';
import { readFile } from 'node:fs/promises';
import { dataset } from './support.mjs';

/** What `run` throws. */
function thrown(run) {
  try {
    run();
  } catch (error) {
    return error;
  }
  assert.fail('nothing was thrown');
}

const valid = await dataset('tests/contract/data');
full.initSync({ module: await readFile(new URL(import.meta.resolve('@gzupark/matrix-engine-rust/matrix_wasm_bg.wasm'))) });

test('data that cannot be merged throws an Error named DataError', () => {
  const error = thrown(() => createMatrix({ ...valid, taxonomy: '{' }));

  assert.ok(error instanceof Error);
  assert.equal(error.name, 'DataError');
  assert.equal(typeof error.stack, 'string');
});

test('a DataError lists every problem with its code and message', () => {
  const error = thrown(() => createMatrix({ ...valid, taxonomy: '{', sources: '[' }));

  assert.deepEqual(
    error.problems.map(({ code, origin }) => ({ code, origin })),
    [
      { code: 'malformed_file', origin: { input: 'taxonomy' } },
      { code: 'malformed_file', origin: { input: 'sources' } },
    ],
  );
  assert.ok(error.problems.every((problem) => typeof problem.message === 'string' && problem.message !== ''));
  assert.equal(error.message, error.problems.map((problem) => problem.message).join('\n'));
});

test('a query the caller can fix throws an Error named QueryError', () => {
  const matrix = createMatrix(valid);
  const error = thrown(() => matrix.cell({ date: '2026-01-01', account: 'nowhere', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' }));

  assert.ok(error instanceof Error);
  assert.equal(error.name, 'QueryError');
  assert.equal(typeof error.stack, 'string');
});

test('a QueryError lists every problem with its code and fields', () => {
  const matrix = createMatrix(valid);
  const error = thrown(() => matrix.cell({ date: '2026-02-30', account: 'nowhere', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' }));

  assert.deepEqual(error.problems, [
    { code: 'invalid_date', key: 'date', date: '2026-02-30', message: 'date "2026-02-30" is not a calendar day in YYYY-MM-DD' },
    { code: 'unknown_id', kind: 'account', id: 'nowhere', message: 'account "nowhere" does not exist' },
  ]);
});

test('data that cannot be merged throws the DataError class the entry exports', () => {
  const error = thrown(() => createMatrix({ ...valid, taxonomy: '{' }));

  assert.ok(error instanceof DataError);
  assert.ok(!(error instanceof QueryError));
});

test('a query the caller can fix throws the QueryError class the entry exports', () => {
  const error = thrown(() => createMatrix(valid).cell({ date: '2026-01-01', account: 'nowhere', metric: 'sample_limit' }));

  assert.ok(error instanceof QueryError);
  assert.ok(!(error instanceof DataError));
});

test('the entry with the cube exports the classes its errors are made from', () => {
  const error = thrown(() => full.createMatrix({ ...valid, taxonomy: '{' }));

  assert.ok(error instanceof full.DataError);
  assert.ok(thrown(() => full.createMatrix(valid).cell({ date: 'x', account: 'general', metric: 'sample_limit' })) instanceof full.QueryError);
});

for (const key of ['get', 'set']) {
  test(`an inherited ${key} on every object leaves the errors of the engine as they are`, (context) => {
    Object.defineProperty(Object.prototype, key, { configurable: true, writable: true, value: () => {} });
    context.after(() => delete Object.prototype[key]);

    const data = thrown(() => createMatrix({ ...valid, taxonomy: '{' }));
    const query = thrown(() => createMatrix(valid).cell({ date: 'x', account: 'general', metric: 'sample_limit' }));
    delete Object.prototype[key];

    assert.ok(data instanceof DataError);
    assert.ok(query instanceof QueryError);
    assert.equal(query.problems[0].code, 'invalid_date');
  });
}

test('an error made without its problems is still the error of its class', () => {
  for (const [Class, name] of [[DataError, 'DataError'], [QueryError, 'QueryError']]) {
    const error = new Class(undefined);

    assert.ok(error instanceof Class);
    assert.equal(error.name, name);
    assert.equal(error.message, '');
  }
});
