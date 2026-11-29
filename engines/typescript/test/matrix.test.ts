import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix, QueryError } from '../src/index.ts';
import type { CellQuery } from '../src/index.ts';
import { readContractInput } from './support/datasets.ts';

const input = await readContractInput();
const matrix = () => createMatrix(input);

type Writable<T> = { -readonly [K in keyof T]: Writable<T[K]> };
/** The types say readonly, but nothing is frozen. A caller who ignores the types can still write. */
const writable = <T>(value: T): Writable<T> => value as Writable<T>;

const kospi: CellQuery = { date: '2025-12-31', account: 'general', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' };

function unknownIdOf(call: () => unknown): [string, string] | undefined {
  try {
    call();
  } catch (error) {
    assert.ok(error instanceof QueryError, 'throws a QueryError');
    const [problem] = error.problems;
    return problem?.code === 'unknown_id' ? [problem.kind, problem.id] : undefined;
  }
  return assert.fail('did not throw');
}

test('항목의 규칙 ID 로 기록된 규칙 전체를 찾는다', () => {
  const rule = matrix().rule('sample_fee_a1b2');

  assert.equal(rule.id, 'sample_fee_a1b2');
  assert.equal(rule.metric, 'sample_fee');
  assert.equal(rule.date_basis, 'settlement_date');
  assert.equal(rule.legal_status, 'notice');
  assert.deepEqual(rule.sources, [{ id: 'sample_notice' }]);
});

test('규칙 ID 가 없으면 unknown_id 로 알린다', () => {
  assert.deepEqual(
    unknownIdOf(() => matrix().rule('no_such_rule')),
    ['rule', 'no_such_rule'],
  );
});

test('규칙이 가리키는 출처를 ID 로 찾는다', () => {
  const source = matrix().source('sample_notice');

  assert.equal(source.id, 'sample_notice');
  assert.equal(typeof source.title, 'string');
  assert.equal(typeof source.url, 'string');
});

test('출처 ID 가 없으면 unknown_id 로 알린다', () => {
  assert.deepEqual(
    unknownIdOf(() => matrix().source('no_such_source')),
    ['source', 'no_such_source'],
  );
});

test('분류는 네 축의 항목을 파일에 적힌 순서로 담는다', () => {
  const { taxonomy } = matrix();
  const file = input.taxonomy as Record<'accounts' | 'products' | 'metrics' | 'components', { id: string }[]>;

  assert.deepEqual(taxonomy.accounts.map((item) => item.id), file.accounts.map((item) => item.id));
  assert.deepEqual(taxonomy.products.map((item) => item.id), file.products.map((item) => item.id));
  assert.deepEqual(taxonomy.metrics.map((item) => item.id), file.metrics.map((item) => item.id));
  assert.deepEqual(taxonomy.components.map((item) => item.id), file.components.map((item) => item.id));
});

test('받은 규칙을 바꿔도 같은 데이터의 다음 규칙은 그대로이다', () => {
  const one = matrix();
  const before = structuredClone(one.rule('sample_fee_a1b2'));

  const received = writable(one.rule('sample_fee_a1b2'));
  received.id = 'changed';
  received.sources?.push({ id: 'extra' });
  if (received.state === 'value' && received.value.type === 'rate') received.value.rate = '9';

  assert.deepEqual(one.rule('sample_fee_a1b2'), before);
});

test('받은 출처를 바꿔도 같은 데이터의 다음 출처는 그대로이다', () => {
  const one = matrix();
  const before = structuredClone(one.source('sample_notice'));

  Object.assign(one.source('sample_notice'), { title: 'changed' });

  assert.deepEqual(one.source('sample_notice'), before);
});

test('받은 조회 결과를 바꿔도 같은 칸의 다음 결과는 그대로이다', () => {
  const one = matrix();
  const before = structuredClone(one.cell(kospi));

  const received = writable(one.cell(kospi));
  const [entry] = received.entries;
  assert.ok(entry);
  entry.rule_id = 'changed';
  entry.conditions?.push('extra');
  if (entry.state === 'value' && entry.value.type === 'rate') entry.value.rate = '9';
  received.entries.length = 0;

  assert.deepEqual(one.cell(kospi), before);
  assert.equal(one.rule('kospi_stt_8c89').id, 'kospi_stt_8c89');
});

test('받은 분류를 바꿔도 다음 분류와 조회는 그대로이다', () => {
  const one = matrix();
  const before = structuredClone(one.taxonomy);
  const expected = one.cell(kospi);

  const received = writable(one.taxonomy);
  assert.ok(received.accounts[0]);
  received.accounts[0].name = 'changed';
  received.accounts.length = 0;
  received.metrics.length = 0;

  assert.deepEqual(one.taxonomy, before);
  assert.deepEqual(one.cell(kospi), expected);
});

test('같은 입력으로 만든 두 데이터는 서로 영향을 주지 않는다', () => {
  const first = matrix();
  const second = matrix();

  writable(first.rule('sample_fee_a1b2')).id = 'changed';
  Object.assign(first.taxonomy.accounts[0] ?? {}, { name: 'changed' });

  assert.equal(second.rule('sample_fee_a1b2').id, 'sample_fee_a1b2');
  assert.notEqual(second.taxonomy.accounts[0]?.name, 'changed');
});
