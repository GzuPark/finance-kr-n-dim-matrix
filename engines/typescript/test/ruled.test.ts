import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix, QueryError } from '../src/index.ts';
import type { CellQuery } from '../src/index.ts';
import { ineligible, rule, smallInput } from './support/small-input.ts';

const DATE = '2026-06-01';

/** Products p and q. The eligibility rule makes account a × p untradable, and fee has its own rule on a × p only. */
const shadowed = (fee: Record<string, unknown> = {}) =>
  createMatrix(smallInput([ineligible({ id: 'blocked' }), rule({ id: 'own', ...fee })], { products: [{ id: 'q', name: 'Q', kind: 'stock', listing: 'kr' }] }));

const ON_P: CellQuery = { date: DATE, account: 'a', product: 'p', metric: 'fee' };

test('거래 불가가 가린 칸도 cell 은 불가로 답한다', () => {
  assert.deepStrictEqual(shadowed().cell(ON_P), { status: 'ineligible', entries: [], eligibility_rule: 'blocked' });
});

test('거래 불가가 가린 칸이어도 그 항목의 규칙이 있으면 ruled 는 true 이다', () => {
  assert.equal(shadowed().ruled(ON_P), true);
});

test('그 항목의 규칙이 없는 칸은 ruled 가 false 이다', () => {
  assert.equal(shadowed().ruled({ ...ON_P, product: 'q' }), false);
});

test('기간 밖의 규칙은 ruled 에 세지 않는다', () => {
  assert.equal(shadowed({ effective_from: '2027-01-01' }).ruled(ON_P), false);
});

test('정부안 규칙은 include_pending 일 때만 ruled 에 센다', () => {
  const matrix = shadowed({ legal_status: 'proposed' });

  assert.deepStrictEqual([matrix.ruled(ON_P), matrix.ruled({ ...ON_P, include_pending: true })], [false, true]);
});

test('ruled 는 잘못된 인자에 cell 과 같은 QueryError 를 던진다', () => {
  const matrix = shadowed();
  const problemsOf = (run: () => unknown) => {
    try {
      run();
    } catch (error) {
      assert.ok(error instanceof QueryError, 'QueryError 가 아닌 것이 던져짐');
      return error.problems;
    }
    return assert.fail('던지지 않음');
  };
  const bad = [
    { ...ON_P, date: '2026-02-30' },
    { ...ON_P, account: 'nope' },
    { ...ON_P, product: undefined },
    { ...ON_P, include_pending: 'yes' },
  ] as unknown as CellQuery[];

  for (const query of bad) {
    assert.deepStrictEqual(problemsOf(() => matrix.ruled(query)), problemsOf(() => matrix.cell(query)));
  }
});
