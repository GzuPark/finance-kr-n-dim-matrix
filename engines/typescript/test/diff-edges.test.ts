import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix } from '../src/index.ts';
import type { DiffQuery, Matrix } from '../src/index.ts';
import { ineligible, rule, smallInput } from './support/small-input.ts';

type Writable<T> = { -readonly [K in keyof T]: Writable<T[K]> };
const writable = <T>(value: T): Writable<T> => value as Writable<T>;

const feeQuery: DiffQuery = { from: '2025-06-01', to: '2026-06-01', account: 'a', product: 'p', metric: 'fee' };

const matrixOf = (...rules: Record<string, unknown>[]): Matrix => createMatrix(smallInput(rules));

const rate = (value: string) => ({ type: 'rate', rate: value, base: 'sale_proceeds' }) as const;

const until2026 = { effective_to: '2026-01-01' };
const from2026 = { effective_from: '2026-01-01' };

test('값의 키 순서가 달라도 내용이 같으면 변화가 아니다', () => {
  const matrix = matrixOf(
    rule({ id: 'old', ...until2026, value: { type: 'rate', rate: '0.001', base: 'sale_proceeds' } }),
    rule({ id: 'new', ...from2026, value: { base: 'sale_proceeds', rate: '0.001', type: 'rate' } }),
  );

  assert.deepStrictEqual(matrix.diff(feeQuery), { from_status: 'resolved', to_status: 'resolved', changes: [] });
});

test('값의 내용이 다르면 값의 변화로 보고한다', () => {
  const matrix = matrixOf(rule({ id: 'old', ...until2026 }), rule({ id: 'new', ...from2026, value: rate('0.002') }));

  assert.deepStrictEqual(matrix.diff(feeQuery).changes, [
    { kind: 'value_changed', from: { rule_id: 'old', state: 'value', value: rate('0.001') }, to: { rule_id: 'new', state: 'value', value: rate('0.002') } },
  ]);
});

test('조건의 순서가 다르면 다른 조건으로 보고 제거와 추가로 나온다', () => {
  const matrix = matrixOf(
    rule({ id: 'b_old', ...until2026, conditions: ['x', 'y'] }),
    rule({ id: 'a_new', ...from2026, conditions: ['y', 'x'] }),
  );

  assert.deepStrictEqual(matrix.diff(feeQuery).changes, [
    { kind: 'added', conditions: ['y', 'x'], to: { rule_id: 'a_new', state: 'value', value: rate('0.001') } },
    { kind: 'removed', conditions: ['x', 'y'], from: { rule_id: 'b_old', state: 'value', value: rate('0.001') } },
  ]);
});

test('조건이 같은 규칙끼리만 짝짓는다', () => {
  const matrix = matrixOf(
    rule({ id: 'old_x', ...until2026, conditions: ['x'] }),
    rule({ id: 'old_y', ...until2026, conditions: ['y'], value: rate('0.003') }),
    rule({ id: 'new_x', ...from2026, conditions: ['x'], value: rate('0.002') }),
    rule({ id: 'new_y', ...from2026, conditions: ['y'], value: rate('0.003') }),
  );

  assert.deepStrictEqual(
    matrix.diff(feeQuery).changes.map((change) => [change.kind, change.conditions]),
    [['value_changed', ['x']]],
  );
});

test('앞 날짜가 뒤 날짜보다 늦으면 거꾸로 비교한 결과를 돌려준다', () => {
  const matrix = matrixOf(rule({ id: 'old', ...until2026 }), rule({ id: 'new', ...from2026, value: rate('0.002') }));

  assert.deepStrictEqual(matrix.diff({ ...feeQuery, from: '2026-06-01', to: '2025-06-01' }).changes, [
    { kind: 'value_changed', from: { rule_id: 'new', state: 'value', value: rate('0.002') }, to: { rule_id: 'old', state: 'value', value: rate('0.001') } },
  ]);
});

test('앞 날짜와 뒤 날짜가 같으면 변화 없이 그 날의 상태를 알린다', () => {
  const matrix = matrixOf(rule({ id: 'old', ...until2026 }));

  assert.deepStrictEqual(matrix.diff({ ...feeQuery, from: '2025-06-01', to: '2025-06-01' }), { from_status: 'resolved', to_status: 'resolved', changes: [] });
  assert.deepStrictEqual(matrix.diff({ ...feeQuery, from: '2030-01-01', to: '2030-01-01' }), { from_status: 'unknown', to_status: 'unknown', changes: [] });
});

test('거래 불가가 된 칸은 사라진 규칙을 제거로 보고한다', () => {
  const matrix = matrixOf(rule({ id: 'fee' }), ineligible({ id: 'blocked', ...from2026 }));

  assert.deepStrictEqual(matrix.diff(feeQuery), {
    from_status: 'resolved',
    to_status: 'ineligible',
    changes: [{ kind: 'removed', from: { rule_id: 'fee', state: 'value', value: rate('0.001') } }],
  });
});

test('거래 불가였다가 풀린 칸은 생긴 규칙을 추가로 보고한다', () => {
  const matrix = matrixOf(rule({ id: 'fee' }), ineligible({ id: 'blocked', ...until2026 }));

  assert.deepStrictEqual(matrix.diff(feeQuery), {
    from_status: 'ineligible',
    to_status: 'resolved',
    changes: [{ kind: 'added', to: { rule_id: 'fee', state: 'value', value: rate('0.001') } }],
  });
});

test('양쪽이 모두 거래 불가이면 변화가 없다', () => {
  const matrix = matrixOf(rule({ id: 'fee' }), ineligible({ id: 'blocked' }));

  assert.deepStrictEqual(matrix.diff(feeQuery), { from_status: 'ineligible', to_status: 'ineligible', changes: [] });
});

test('변화의 순서는 세목 순서를 따르고 제거와 추가를 가르지 않는다', () => {
  const matrix = matrixOf(
    rule({ id: 'a_old', ...until2026, component: 'c2' }),
    rule({ id: 'z_new', ...from2026, component: 'c1' }),
  );

  assert.deepStrictEqual(
    matrix.diff(feeQuery).changes.map((change) => [change.kind, change.component]),
    [
      ['added', 'c1'],
      ['removed', 'c2'],
    ],
  );
});

test('앞 세목의 제거는 뒤 세목의 추가보다 먼저 나온다', () => {
  const matrix = matrixOf(
    rule({ id: 'old', ...until2026, component: 'c1' }),
    rule({ id: 'new', ...from2026, component: 'c2' }),
  );

  assert.deepStrictEqual(
    matrix.diff(feeQuery).changes.map((change) => [change.kind, change.component]),
    [
      ['removed', 'c1'],
      ['added', 'c2'],
    ],
  );
});

test('의결된 안은 같은 세목과 조건의 현재 규칙과 짝짓지 않는다', () => {
  const matrix = matrixOf(
    rule({ id: 'draft', ...until2026, legal_status: 'passed', value: rate('0.002') }),
    rule({ id: 'law', ...from2026 }),
  );

  assert.deepStrictEqual(matrix.diff({ ...feeQuery, include_pending: true }).changes, [
    { kind: 'added', to: { rule_id: 'law', state: 'value', value: rate('0.001') } },
    { kind: 'removed', from: { rule_id: 'draft', state: 'value', value: rate('0.002') } },
  ]);
});

test('짝의 순서는 뒤 날짜의 규칙으로 정한다', () => {
  const matrix = matrixOf(
    rule({ id: 'b1', ...until2026, conditions: ['x'] }),
    rule({ id: 'a0', ...until2026, conditions: ['y'] }),
    rule({ id: 'b2', ...from2026, conditions: ['x'], value: rate('0.002') }),
    rule({ id: 'c9', ...from2026, conditions: ['y'], value: rate('0.002') }),
  );

  assert.deepStrictEqual(
    matrix.diff(feeQuery).changes.map((change) => change.kind === 'removed' || change.kind === 'added' ? change.kind : change.to.rule_id),
    ['b2', 'c9'],
  );
});

test('미검증 포함은 양쪽 날짜에 모두 적용된다', () => {
  const matrix = matrixOf(rule({ id: 'hidden', ...from2026, review_status: 'unverified' }));

  assert.deepStrictEqual(matrix.diff(feeQuery).changes, []);
  assert.deepStrictEqual(
    matrix.diff({ ...feeQuery, include_unverified: true }).changes.map((change) => change.kind),
    ['added'],
  );
});

test('받은 비교 결과를 바꿔도 같은 질문의 다음 결과는 그대로이다', () => {
  const matrix = matrixOf(rule({ id: 'old', ...until2026, conditions: ['x'] }), rule({ id: 'new', ...from2026, conditions: ['x'], value: rate('0.002') }));
  const before = structuredClone(matrix.diff(feeQuery));

  const received = writable(matrix.diff(feeQuery));
  const [change] = received.changes;
  assert.ok(change && change.kind === 'value_changed');
  change.conditions?.push('extra');
  change.to.rule_id = 'changed';
  if (change.to.state === 'value' && change.to.value.type === 'rate') change.to.value.rate = '9';
  received.changes.length = 0;

  assert.deepStrictEqual(matrix.diff(feeQuery), before);
  assert.equal(matrix.rule('new').id, 'new');
  assert.deepStrictEqual(matrix.cell({ date: '2026-06-01', account: 'a', product: 'p', metric: 'fee' }).entries.map((entry) => entry.conditions), [['x']]);
});
