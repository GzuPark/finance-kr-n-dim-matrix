import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix } from '../src/index.ts';
import type { CellQuery, CellResult } from '../src/index.ts';
import { ineligible, rule, smallInput } from './support/small-input.ts';

const query: CellQuery = { date: '2026-01-01', account: 'a', product: 'p', metric: 'fee', include_pending: true };

const ruleIds = (result: CellResult) => result.entries.map((entry) => entry.rule_id);
const ask = (rules: Record<string, unknown>[], extra: Partial<CellQuery> = {}) => createMatrix(smallInput(rules)).cell({ ...query, ...extra });

test('같은 세목에서는 규칙 ID 가 뒤져도 현재 규칙이 정부안보다 먼저 나온다', () => {
  const result = ask([
    rule({ id: 'a_proposed', component: 'c1', legal_status: 'proposed' }),
    rule({ id: 'z_current', component: 'c1' }),
  ]);

  assert.deepEqual(ruleIds(result), ['z_current', 'a_proposed']);
});

test('의결된 안도 정부안으로 보아 현재 규칙보다 뒤에 나온다', () => {
  const result = ask([
    rule({ id: 'a_passed', component: 'c1', legal_status: 'passed' }),
    rule({ id: 'z_notice', component: 'c1', legal_status: 'notice' }),
  ]);

  assert.deepEqual(ruleIds(result), ['z_notice', 'a_passed']);
});

test('의결된 안은 정부안 포함을 켜지 않으면 빠진다', () => {
  const result = ask([rule({ id: 'a_passed', legal_status: 'passed' })], { include_pending: false });

  assert.deepEqual(result, { status: 'unknown', entries: [] });
});

test('세목이 다르면 정부안인지보다 세목의 순서가 먼저이다', () => {
  const result = ask([
    rule({ id: 'a_current_c2', component: 'c2' }),
    rule({ id: 'z_proposed_c1', component: 'c1', legal_status: 'proposed' }),
  ]);

  assert.deepEqual(ruleIds(result), ['z_proposed_c1', 'a_current_c2']);
});

test('세목이 없는 규칙은 규칙 ID 가 뒤져도 세목이 있는 규칙보다 먼저 나온다', () => {
  const result = ask([rule({ id: 'a_with', component: 'c1' }), rule({ id: 'z_without' })]);

  assert.deepEqual(ruleIds(result), ['z_without', 'a_with']);
  assert.equal('component' in (result.entries[0] ?? {}), false);
  assert.equal(result.entries[1]?.component, 'c1');
});

test('세목도 정부안 여부도 같으면 규칙 ID 의 사전순이다', () => {
  const result = ask([
    rule({ id: 'b_rule', conditions: ['second'] }),
    rule({ id: 'B_rule', conditions: ['upper'] }),
    rule({ id: 'a_rule', conditions: ['first'] }),
  ]);

  assert.deepEqual(ruleIds(result), ['B_rule', 'a_rule', 'b_rule']);
});

test('거래 불가 규칙이 여럿이면 나열 순서에서 첫 규칙을 근거로 알린다', () => {
  const result = ask(
    [
      ineligible({ id: 'a_proposed', legal_status: 'proposed' }),
      ineligible({ id: 'z_current', conditions: ['x'] }),
      ineligible({ id: 'y_current', conditions: ['y'] }),
    ],
    {},
  );

  assert.deepEqual(result, { status: 'ineligible', entries: [], eligibility_rule: 'y_current' });
});

test('거래 불가 규칙이 정부안뿐이면 정부안 포함을 켜야 거래 불가로 알린다', () => {
  const rules = [ineligible({ id: 'only_proposed', legal_status: 'proposed' })];

  assert.equal(ask([...rules, rule({ id: 'fee_rule' })], { include_pending: false }).status, 'resolved');
  assert.deepEqual(ask([...rules, rule({ id: 'fee_rule' })]), { status: 'ineligible', entries: [], eligibility_rule: 'only_proposed' });
});
