import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix } from '../src/index.ts';
import type { CellQuery } from '../src/index.ts';
import { ineligible, rule, smallInput } from './support/small-input.ts';

const query: CellQuery = { date: '2026-01-01', account: 'a', product: 'p', metric: 'fee' };

const ask = (rules: Record<string, unknown>[], extra: Partial<CellQuery> = {}) => createMatrix(smallInput(rules)).cell({ ...query, ...extra });

test('미검증 거래 불가 규칙은 기본 조회에서 거래를 막지 않는다', () => {
  const result = ask([ineligible({ id: 'unverified_block', review_status: 'unverified' }), rule({ id: 'fee_rule' })]);

  assert.deepEqual(
    result.entries.map((entry) => entry.rule_id),
    ['fee_rule'],
  );
});

test('미검증 포함을 켜면 미검증 거래 불가 규칙이 거래를 막는다', () => {
  const result = ask([ineligible({ id: 'unverified_block', review_status: 'unverified' }), rule({ id: 'fee_rule' })], { include_unverified: true });

  assert.deepEqual(result, { status: 'ineligible', entries: [], eligibility_rule: 'unverified_block' });
});

test('검토 상태가 충돌인 규칙은 기본 조회에서도 나온다', () => {
  const result = ask([rule({ id: 'conflicting', review_status: 'conflict' })]);

  assert.deepEqual(
    result.entries.map((entry) => entry.rule_id),
    ['conflicting'],
  );
});
