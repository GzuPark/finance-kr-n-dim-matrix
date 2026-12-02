import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatrix } from '@gzupark/matrix-engine-rust/query';
import { dataset } from './support.mjs';

const input = await dataset('tests/contract/data');
const matrix = createMatrix(input);
const recorded = input.taxonomy;

test('the taxonomy lists every member in file order with every key the file records, as in the TypeScript engine', () => {
  assert.deepEqual(matrix.taxonomy, {
    accounts: recorded.accounts,
    products: recorded.products,
    metrics: recorded.metrics,
    components: recorded.components,
  });
  assert.ok(recorded.products.some((product) => 'kind' in product && 'listing' in product));
});

test('the taxonomy is a new object on every read', () => {
  const read = matrix.taxonomy;

  read.accounts.length = 0;

  assert.ok(matrix.taxonomy.accounts.length > 0);
});

/** The name and problems of what `run` throws, without the messages. */
function thrown(run) {
  try {
    run();
  } catch (error) {
    return { name: error.name, problems: error.problems.map(({ message, ...fields }) => fields) };
  }
  assert.fail('nothing was thrown');
}

test('every rule is read as its file records it', () => {
  const rules = Object.values(input.rules).flatMap((file) => file.rules);

  assert.ok(rules.length > 0);
  for (const rule of rules) {
    assert.deepEqual(matrix.rule(rule.id), rule, rule.id);
  }
});

test('every source is read as its file records it', () => {
  const { sources } = input.sources;

  assert.ok(sources.length > 0);
  for (const source of sources) {
    assert.deepEqual(matrix.source(source.id), source, source.id);
  }
});

test('a rule or source ID that does not exist is a QueryError', () => {
  assert.deepEqual(thrown(() => matrix.rule('nowhere')), {
    name: 'QueryError',
    problems: [{ code: 'unknown_id', kind: 'rule', id: 'nowhere' }],
  });
  assert.deepEqual(thrown(() => matrix.source('nowhere')), {
    name: 'QueryError',
    problems: [{ code: 'unknown_id', kind: 'source', id: 'nowhere' }],
  });
});

test('an ID that is not a string is an invalid argument', () => {
  for (const read of [(id) => matrix.rule(id), (id) => matrix.source(id)]) {
    assert.deepEqual(thrown(() => read(1)), {
      name: 'QueryError',
      problems: [{ code: 'invalid_argument', key: 'id', expected: 'string' }],
    });
  }
});
