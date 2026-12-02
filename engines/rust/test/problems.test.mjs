import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatrix } from '@gzupark/matrix-engine-rust/query';
import { dataset } from './support.mjs';

const valid = await dataset('tests/contract/data');

/** A rule of `general` and `sample_limit` with `fields` on top. */
const rule = (id, fields = {}) => ({
  id,
  accounts: ['general'],
  metric: 'sample_limit',
  state: 'unknown',
  effective_from: '2020-01-01',
  effective_to: null,
  date_basis: 'trade_date',
  legal_status: 'enacted',
  review_status: 'verified',
  ...fields,
});

const rulesFile = (rules) => ({ schema_version: 1, rules });

const rate = (id, value, fields = {}) =>
  rule(id, { state: 'value', value: { type: 'rate', rate: value, base: 'sale_proceeds' }, ...fields });

/** The problems of merging `input`, each without its message. */
function problems(input) {
  try {
    createMatrix(input);
  } catch (error) {
    return error.problems.map(({ message, ...fields }) => fields);
  }
  assert.fail('the data was merged');
}

test('a file of another schema version or of a bad shape names the file and the place', () => {
  const input = {
    ...valid,
    taxonomy: { schema_version: 2 },
    sources: [],
    rules: { 'a.json': rulesFile([{ note: 'no id' }]), 'b.json': { schema_version: 1 } },
  };

  assert.deepEqual(problems(input), [
    { code: 'unsupported_version', origin: { input: 'taxonomy' } },
    { code: 'malformed_file', origin: { input: 'sources' } },
    { code: 'malformed_file', origin: { input: 'rules', label: 'a.json' }, key: 'rules', index: 0 },
    { code: 'malformed_file', origin: { input: 'rules', label: 'b.json' }, key: 'rules' },
  ]);
});

test('an ID used twice names its kind and every origin that holds it', () => {
  const file = rulesFile([rule('twice')]);

  assert.deepEqual(problems({ ...valid, rules: { 'a.json': file, 'b.json': file } }), [
    { code: 'duplicate_id', kind: 'rule', id: 'twice', origins: [{ input: 'rules', label: 'a.json' }, { input: 'rules', label: 'b.json' }] },
  ]);
});

test('a component the taxonomy lacks names the rule and the component', () => {
  const file = rulesFile([rule('lost', { component: 'nowhere' })]);

  assert.deepEqual(problems({ ...valid, rules: { 'a.json': file } }), [
    { code: 'unknown_component', origin: { input: 'rules', label: 'a.json' }, rule: 'lost', component: 'nowhere' },
  ]);
});

test('a rate the engine cannot compute exactly names the rule', () => {
  const file = rulesFile([rate('sixteen_places', '0.0000000000000001')]);

  assert.deepEqual(problems({ ...valid, rules: { 'a.json': file } }), [
    { code: 'unsupported_rate', origin: { input: 'rules', label: 'a.json' }, rule: 'sixteen_places' },
  ]);
});

test('rates of one cell adding up too far name the cell, without a product for a metric per account', () => {
  const fee = (id, value) => rate(id, value, { metric: 'sample_fee', products: ['sample_product'] });
  const file = rulesFile([rate('d', '600'), rate('e', '400.000000000000001'), fee('a', '600'), fee('b', '400.000000000000001')]);

  assert.deepEqual(problems({ ...valid, rules: { 'a.json': file } }), [
    { code: 'unsupported_rate_sum', account: 'general', metric: 'sample_limit' },
    { code: 'unsupported_rate_sum', account: 'general', product: 'sample_product', metric: 'sample_fee' },
  ]);
});

test('a file given as its text instead of its parsed value is a malformed file', () => {
  assert.deepEqual(problems({ ...valid, rules: { 'a.json': '{"schema_version":1,"rules":[]}' } }), [{ code: 'malformed_file', origin: { input: 'rules', label: 'a.json' } }]);
});

/** The problems of the `cell` query with `query` on top of a date and an account, each without its message. */
function queryProblems(query) {
  try {
    createMatrix(valid).cell({ date: '2026-01-01', account: 'general', ...query });
  } catch (error) {
    return error.problems.map(({ message, ...fields }) => fields);
  }
  assert.fail('the query was answered');
}

test('a product given for a metric per account names the metric and the product', () => {
  assert.deepEqual(queryProblems({ metric: 'sample_limit', product: 'sample_product' }), [
    { code: 'product_not_allowed', metric: 'sample_limit', product: 'sample_product' },
  ]);
});

test('a product missing for a metric per product names the metric', () => {
  assert.deepEqual(queryProblems({ metric: 'sample_fee' }), [{ code: 'product_required', metric: 'sample_fee' }]);
});

/** A rule file whose one rule `big` has an amount written as `amount` in the JSON text, parsed as a page would parse it. */
const amountFile = (amount) =>
  JSON.parse(
    JSON.stringify(rulesFile([rule('big', { state: 'value', value: { type: 'amount', amount: '__AMOUNT__', currency: 'KRW' } })])).replace('"__AMOUNT__"', amount),
  );

test('a number in a rule value that JS cannot hold exactly names the rule', () => {
  for (const amount of ['9007199254740992', '18446744073709551616']) {
    assert.deepEqual(problems({ ...valid, rules: { 'a.json': amountFile(amount) } }), [{ code: 'unsupported_number', origin: { input: 'rules', label: 'a.json' }, rule: 'big' }], amount);
  }
});

test('the largest number JS holds exactly is merged', () => {
  assert.doesNotThrow(() => createMatrix({ ...valid, rules: { 'a.json': amountFile('9007199254740991') } }));
});

test('a number JS cannot hold is reported with the other problems of the data', () => {
  assert.deepEqual(problems({ ...valid, sources: '[', rules: { 'a.json': amountFile('9007199254740992') } }), [
    { code: 'malformed_file', origin: { input: 'sources' } },
    { code: 'unsupported_number', origin: { input: 'rules', label: 'a.json' }, rule: 'big' },
  ]);
});
