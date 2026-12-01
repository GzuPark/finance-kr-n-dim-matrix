import assert from 'node:assert/strict';
import test from 'node:test';
import { createMatrix, QueryError } from '../src/index.ts';
import type { DatasetInput, DiffGridQuery, GridQuery } from '../src/index.ts';
import { rule } from './support/small-input.ts';

function gridInput(): DatasetInput {
  return {
    taxonomy: {
      schema_version: 1,
      accounts: ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id })),
      products: ['p', 'q'].map((id) => ({ id, name: id, kind: 'stock', listing: 'kr' })),
      metrics: [
        { id: 'fee', name: 'F', scope: 'combination' },
        { id: 'limit', name: 'L', scope: 'account' },
        { id: 'unused', name: 'U', scope: 'combination' },
      ],
      components: [],
    },
    sources: { schema_version: 1, sources: [] },
    rules: { 'r.json': { schema_version: 1, rules: [
      rule({ id: 'active', effective_to: '2026-01-01' }),
      rule({ id: 'review', accounts: ['b'], review_status: 'unverified' }),
      rule({ id: 'draft', accounts: ['c'], legal_status: 'proposed' }),
      rule({ id: 'passed', accounts: ['c'], products: ['q'], legal_status: 'passed' }),
      rule({ id: 'future', accounts: ['d'], effective_from: '2026-01-01' }),
      rule({ id: 'account', products: undefined, metric: 'limit', effective_to: '2026-01-01' }),
    ] } },
  };
}

const date = '2025-01-01';

test('grid retains every coordinate in taxonomy order and splits metric scopes', () => {
  const result = createMatrix(gridInput()).grid({ date });
  assert.deepEqual(result.accounts, ['a', 'b']);
  assert.deepEqual(result.combination.map(({ account, product, metric }) => [account, product, metric]), [
    ['a', 'p', 'fee'], ['a', 'p', 'unused'], ['a', 'q', 'fee'], ['a', 'q', 'unused'],
    ['b', 'p', 'fee'], ['b', 'p', 'unused'], ['b', 'q', 'fee'], ['b', 'q', 'unused'],
  ]);
  assert.deepEqual(result.account.map(({ account, metric }) => [account, metric]), [['a', 'limit'], ['b', 'limit']]);
  assert.equal('product' in result.account[0]!, false);
  assert.deepEqual(result.combination[1]?.result, { status: 'unknown', entries: [] });
  assert.equal(result.account[0]?.result.status, 'resolved');
});

test('grid default accounts use the half-open period and exclude pending rules', () => {
  const matrix = createMatrix(gridInput());
  assert.deepEqual(matrix.grid({ date: '2024-12-31', include_pending: true }).accounts, []);
  assert.deepEqual(matrix.grid({ date: '2026-01-01' }).accounts, ['b', 'd']);
  assert.deepEqual(matrix.grid({ date, include_pending: true, include_unverified: true }).accounts, ['a', 'b']);
});

test('grid explicit accounts override defaults and deduplicate in taxonomy order', () => {
  const matrix = createMatrix(gridInput());
  assert.deepEqual(matrix.grid({ date, accounts: ['d', 'c', 'd', 'a'] }).accounts, ['a', 'c', 'd']);
  assert.deepEqual(matrix.grid({ date, accounts: [] }), { accounts: [], combination: [], account: [] });
});

test('grid applies visibility flags to cell contents without changing account selection', () => {
  const matrix = createMatrix(gridInput());
  assert.equal(matrix.grid({ date, accounts: ['c'] }).combination[0]?.result.status, 'unknown');
  assert.equal(matrix.grid({ date, accounts: ['c'], include_pending: true }).combination[0]?.result.status, 'resolved');
  assert.equal(matrix.grid({ date, accounts: ['c'], include_pending: true }).combination[2]?.result.status, 'resolved');
  assert.equal(matrix.grid({ date }).combination[4]?.result.status, 'unknown');
  assert.equal(matrix.grid({ date, include_unverified: true }).combination[4]?.result.status, 'resolved');
});

test('grid returns independent account lists and nested results', () => {
  const matrix = createMatrix(gridInput());
  const first = matrix.grid({ date });
  const copied = JSON.parse(JSON.stringify(first));
  Reflect.set(first.accounts, 0, 'changed');
  const entry = first.combination[0]?.result.entries[0];
  if (entry?.state === 'value') Reflect.set(entry.value, 'rate', '9');
  assert.deepEqual(matrix.grid({ date }), copied);
});

for (const query of [
  { date: '2025-02-30', accounts: [] },
  { date, accounts: ['missing'] },
  { date, accounts: 'a' },
  { date, accounts: [3] },
  { date, accounts: [], include_pending: 'yes' },
  { date, accounts: [], include_unverified: 1 },
]) {
  test(`grid rejects malformed or unknown inputs ${JSON.stringify(query)}`, () => {
    assert.throws(() => createMatrix(gridInput()).grid(query as GridQuery), QueryError);
  });
}

test('grid rejects sparse account lists', () => {
  assert.throws(() => createMatrix(gridInput()).grid({ date, accounts: new Array<string>(1) }), QueryError);
});

for (const [slice, accounts, combination, account] of [
  [{ axis: 'account', id: 'b' }, ['b'], [['b', 'p', 'fee'], ['b', 'p', 'unused'], ['b', 'q', 'fee'], ['b', 'q', 'unused']], [['b', 'limit']]],
  [{ axis: 'product', id: 'q' }, ['a', 'b'], [['a', 'q', 'fee'], ['a', 'q', 'unused'], ['b', 'q', 'fee'], ['b', 'q', 'unused']], []],
  [{ axis: 'metric', id: 'fee' }, ['a', 'b'], [['a', 'p', 'fee'], ['a', 'q', 'fee'], ['b', 'p', 'fee'], ['b', 'q', 'fee']], []],
  [{ axis: 'metric', id: 'limit' }, ['a', 'b'], [], [['a', 'limit'], ['b', 'limit']]],
] satisfies readonly [ { axis: 'account' | 'product' | 'metric'; id: string }, string[], string[][], string[][] ][]) {
  test(`grid slices the ${slice.axis} axis at ${slice.id} without phantom positions`, () => {
    const result = createMatrix(gridInput()).grid({ date, slice });
    assert.deepEqual(result.accounts, accounts);
    assert.deepEqual(result.combination.map(({ account, product, metric }) => [account, product, metric]), combination);
    assert.deepEqual(result.account.map(({ account, metric }) => [account, metric]), account);
  });
}

test('grid intersects an account slice with the selected accounts', () => {
  const matrix = createMatrix(gridInput());
  assert.deepEqual(matrix.grid({ date, accounts: ['a'], slice: { axis: 'account', id: 'b' } }), { accounts: [], combination: [], account: [] });
  assert.deepEqual(matrix.grid({ date, slice: { axis: 'account', id: 'c' } }).accounts, []);
  assert.deepEqual(matrix.grid({ date, accounts: ['c'], slice: { axis: 'account', id: 'c' } }).accounts, ['c']);
});

for (const slice of [
  null, [], 'fee', {}, { axis: 'other', id: 'a' }, { axis: 'metric', id: 1 },
  { axis: 'account', id: 'missing' }, { axis: 'product', id: 'missing' }, { axis: 'metric', id: 'missing' },
]) {
  test(`grid validates slices even when accounts are empty ${JSON.stringify(slice)}`, () => {
    assert.throws(() => createMatrix(gridInput()).grid({ date, accounts: [], slice } as GridQuery), QueryError);
  });
}

test('diffGrid defaults to the union of accounts active at either endpoint', () => {
  const result = createMatrix(gridInput()).diffGrid({ from: date, to: '2026-01-01' });
  assert.deepEqual(result.accounts, ['a', 'b', 'd']);
  assert.equal(result.combination.length, 12);
  assert.deepEqual(result.combination[0]?.result, {
    from_status: 'resolved', to_status: 'unknown',
    changes: [{ kind: 'removed', from: { rule_id: 'active', state: 'value', value: { type: 'rate', rate: '0.001', base: 'sale_proceeds' } } }],
  });
  assert.deepEqual(result.combination[8]?.result, {
    from_status: 'unknown', to_status: 'resolved',
    changes: [{ kind: 'added', to: { rule_id: 'future', state: 'value', value: { type: 'rate', rate: '0.001', base: 'sale_proceeds' } } }],
  });
  assert.deepEqual(result.account.map(({ account, metric }) => [account, metric]), [['a', 'limit'], ['b', 'limit'], ['d', 'limit']]);
});

test('diffGrid explicit account selection overrides both endpoint defaults', () => {
  const matrix = createMatrix(gridInput());
  assert.deepEqual(matrix.diffGrid({ from: date, to: date, accounts: ['d', 'c', 'd'] }).accounts, ['c', 'd']);
  assert.deepEqual(matrix.diffGrid({ from: date, to: date, accounts: [] }), { accounts: [], combination: [], account: [] });
  assert.deepEqual(matrix.diffGrid({ from: date, to: date, include_pending: true }).accounts, ['a', 'b']);
});

test('diffGrid uses the same slices as grid', () => {
  const matrix = createMatrix(gridInput());
  for (const slice of [{ axis: 'account', id: 'b' }, { axis: 'product', id: 'q' }, { axis: 'metric', id: 'fee' }, { axis: 'metric', id: 'limit' }] as const) {
    const before = matrix.grid({ date, accounts: ['a', 'b', 'c'], slice });
    const after = matrix.diffGrid({ from: date, to: date, accounts: ['a', 'b', 'c'], slice });
    assert.deepEqual(after.accounts, before.accounts);
    assert.deepEqual(after.combination.map(({ result: _result, ...coordinate }) => coordinate), before.combination.map(({ result: _result, ...coordinate }) => coordinate));
    assert.deepEqual(after.account.map(({ result: _result, ...coordinate }) => coordinate), before.account.map(({ result: _result, ...coordinate }) => coordinate));
  }
});

test('diffGrid returns independent nested changes', () => {
  const matrix = createMatrix(gridInput());
  const query = { from: date, to: '2026-01-01' };
  const first = matrix.diffGrid(query);
  const copied = JSON.parse(JSON.stringify(first));
  Reflect.set(first.accounts, 0, 'changed');
  const change = first.combination[0]?.result.changes[0];
  if (change?.kind === 'removed' && change.from.state === 'value') Reflect.set(change.from.value, 'rate', '9');
  assert.deepEqual(matrix.diffGrid(query), copied);
});

for (const invalid of [
  { from: '2025-02-30' }, { to: 'yesterday' }, { accounts: [undefined] }, { accounts: ['missing'] },
  { accounts: new Array<string>(1) }, { slice: { axis: 'metric', id: 'missing' } },
  { slice: { axis: 'invalid', id: 'a' } }, { include_pending: 1 }, { include_unverified: 'yes' },
]) {
  test(`diffGrid validates empty grids ${JSON.stringify(invalid)}`, () => {
    assert.throws(() => createMatrix(gridInput()).diffGrid({ from: date, to: date, accounts: [], ...invalid } as DiffGridQuery), QueryError);
  });
}

test('a slice of the wrong shape is an invalid argument that expects a GridSlice', () => {
  assert.throws(
    () => createMatrix(gridInput()).grid({ date, slice: { axis: 'invalid', id: 'a' } } as unknown as GridQuery),
    (error: unknown) => {
      assert.ok(error instanceof QueryError);
      assert.deepStrictEqual(
        error.problems.map(({ message, ...fields }) => fields),
        [{ code: 'invalid_argument', key: 'slice', expected: 'GridSlice' }],
      );
      return true;
    },
  );
});

test('a key of the wrong type hides the problems of the IDs, so only shape problems are told', () => {
  assert.throws(
    () => createMatrix(gridInput()).grid({ date, include_pending: 'yes', slice: { axis: 'metric', id: 'missing' }, accounts: ['missing'] } as unknown as GridQuery),
    (error: unknown) => {
      assert.ok(error instanceof QueryError);
      assert.deepStrictEqual(
        error.problems.map(({ message, ...fields }) => fields),
        [{ code: 'invalid_argument', key: 'include_pending', expected: 'boolean' }],
      );
      return true;
    },
  );
});
