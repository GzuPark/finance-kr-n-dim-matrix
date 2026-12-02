import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { createMatrix } from '@gzupark/matrix-engine-rust/query';
import { dataset } from './support.mjs';

const valid = await dataset('tests/contract/data');
const query = { date: '2026-01-01', account: 'general', product: 'sample_product', metric: 'sample_fee' };

/** The name and problems of what `run` throws. */
function thrown(run) {
  try {
    run();
  } catch (error) {
    return { name: error.name, problems: error.problems };
  }
  assert.fail('nothing was thrown');
}

const invalid = (key, expected, article = 'a') => ({
  code: 'invalid_argument',
  key,
  expected,
  message: `${key} must be ${article} ${expected}`,
});

test('a cell query that is not an object is an invalid argument', () => {
  const matrix = createMatrix(valid);

  for (const given of [undefined, null, 'general', 42]) {
    assert.deepEqual(thrown(() => matrix.cell(given)), { name: 'QueryError', problems: [invalid('query', 'object', 'an')] });
  }
});

test('a cell query key of the wrong type is an invalid argument, every one at once', () => {
  const matrix = createMatrix(valid);
  const given = { date: 20260101, account: null, product: 7, include_pending: 'yes', include_unverified: 1 };

  assert.deepEqual(thrown(() => matrix.cell(given)), {
    name: 'QueryError',
    problems: [
      invalid('date', 'string'),
      invalid('account', 'string'),
      invalid('metric', 'string'),
      invalid('product', 'string'),
      invalid('include_pending', 'boolean'),
      invalid('include_unverified', 'boolean'),
    ],
  });
});

test('an absent product and absent flags are not invalid', () => {
  const matrix = createMatrix(valid);

  assert.equal(matrix.cell({ ...query, metric: 'sample_limit', product: undefined }).status, 'unknown');
});

test('a query of the wrong shape is not checked for meaning', () => {
  const matrix = createMatrix(valid);

  assert.deepEqual(thrown(() => matrix.cell({ ...query, date: 1, account: 'nowhere' })).problems, [invalid('date', 'string')]);
});

test('a dataset that is not an object is an invalid argument', () => {
  for (const given of [undefined, null, 'data']) {
    assert.deepEqual(thrown(() => createMatrix(given)), { name: 'QueryError', problems: [invalid('dataset', 'object', 'an')] });
  }
});

test('a dataset is made from the parsed files, as the TypeScript engine takes them', () => {
  assert.deepEqual(createMatrix(valid).taxonomy.accounts.map(({ id }) => id), valid.taxonomy.accounts.map(({ id }) => id));
});

test('a dataset whose rules are not a plain object is an invalid argument, whatever its files hold', () => {
  assert.deepEqual(thrown(() => createMatrix({ taxonomy: {}, sources: 1, rules: [] })).problems, [invalid('rules', 'object', 'an')]);
});

test('a file that is not an object is a malformed file of the data, not an invalid argument', () => {
  const error = thrown(() => createMatrix({ ...valid, rules: { 'a.json': 1 } }));

  assert.equal(error.name, 'DataError');
  assert.deepEqual(error.problems.map(({ code }) => code), ['malformed_file']);
});

test('a query key whose getter throws is an invalid argument, even an optional one', () => {
  const matrix = createMatrix(valid);
  const given = {
    ...query,
    get include_pending() {
      throw new Error('boom');
    },
  };

  assert.deepEqual(thrown(() => matrix.cell(given)).problems, [invalid('include_pending', 'boolean')]);
});

test('rules whose keys cannot be read are an invalid argument', () => {
  const rules = new Proxy({}, {
    ownKeys() {
      throw new Error('trap');
    },
  });

  assert.deepEqual(thrown(() => createMatrix({ ...valid, rules })).problems, [invalid('rules', 'object', 'an')]);
});

test('rules that are not a plain object are an invalid argument', () => {
  const rules = new Map(Object.entries(valid.rules));

  assert.deepEqual(thrown(() => createMatrix({ ...valid, rules })).problems, [invalid('rules', 'object', 'an')]);
});

test('rules made as a plain object in another realm are read', () => {
  const rules = runInNewContext('({ ...given })', { given: valid.rules });

  assert.notEqual(Object.getPrototypeOf(rules), Object.prototype);
  assert.doesNotThrow(() => createMatrix({ ...valid, rules }));
});
