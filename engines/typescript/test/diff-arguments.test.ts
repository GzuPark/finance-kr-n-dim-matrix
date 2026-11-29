import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix, QueryError } from '../src/index.ts';
import type { DiffQuery, QueryProblem } from '../src/index.ts';
import { readContractInput } from './support/datasets.ts';

const matrix = createMatrix(await readContractInput());

const taxQuery: DiffQuery = { from: '2025-12-31', to: '2026-01-01', account: 'general', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' };

function problemsOf(query: DiffQuery): readonly QueryProblem[] {
  try {
    matrix.diff(query);
  } catch (error) {
    assert.ok(error instanceof QueryError, 'throws a QueryError');
    return error.problems;
  }
  assert.fail('diff did not throw');
}

const asQuery = (value: unknown): DiffQuery => value as DiffQuery;

const summary = (problems: readonly QueryProblem[]) =>
  problems.map((problem) => {
    if (problem.code === 'invalid_date') return `invalid_date ${problem.key}`;
    if (problem.code === 'invalid_argument') return `invalid_argument ${problem.key}`;
    if (problem.code === 'unknown_id') return `unknown_id ${problem.kind}`;
    return problem.code;
  });

test('달력에 없는 앞 날짜는 from 의 invalid_date 로 알린다', () => {
  const problems = problemsOf({ ...taxQuery, from: '2025-02-30' });

  assert.deepEqual(summary(problems), ['invalid_date from']);
  assert.equal((problems[0] as { date: string }).date, '2025-02-30');
});

test('형식이 다른 뒤 날짜는 to 의 invalid_date 로 알린다', () => {
  const problems = problemsOf({ ...taxQuery, to: '2026-1-1' });

  assert.deepEqual(summary(problems), ['invalid_date to']);
  assert.equal((problems[0] as { date: string }).date, '2026-1-1');
});

test('윤년의 2월 29일은 비교 날짜로 받고 윤년이 아닌 해는 받지 않는다', () => {
  assert.doesNotThrow(() => matrix.diff({ ...taxQuery, from: '2024-02-29' }));
  assert.deepEqual(summary(problemsOf({ ...taxQuery, to: '2025-02-29' })), ['invalid_date to']);
});

test('날짜가 문자열이 아니면 from 과 to 를 구분해 invalid_argument 로 알린다', () => {
  for (const key of ['from', 'to'] as const) {
    for (const value of [20251231, null, undefined, ['2025-12-31']]) {
      assert.deepEqual(summary(problemsOf(asQuery({ ...taxQuery, [key]: value }))), [`invalid_argument ${key}`], `${key}: ${String(value)}`);
    }
  }
});

test('앞 날짜와 뒤 날짜가 모두 틀리면 둘 다 알린다', () => {
  assert.deepEqual(summary(problemsOf({ ...taxQuery, from: '2025-02-30', to: '2026-13-01' })), ['invalid_date from', 'invalid_date to']);
});

test('문제는 from, to, 계좌, 항목, 상품의 순서로 알린다', () => {
  const problems = problemsOf({ from: '2025-02-30', to: '2026-13-01', account: 'no_such_account', metric: 'no_such_metric', product: 'no_such_product' });

  assert.deepEqual(summary(problems), ['invalid_date from', 'invalid_date to', 'unknown_id account', 'unknown_id metric', 'unknown_id product']);
});

test('날짜 말고 다른 인자의 문제도 칸 조회와 같은 코드로 알린다', () => {
  const { product: _product, ...withoutProduct } = taxQuery;

  assert.deepEqual(summary(problemsOf(withoutProduct)), ['product_required']);
  assert.deepEqual(summary(problemsOf({ ...taxQuery, metric: 'sample_limit' })), ['product_not_allowed']);
  assert.deepEqual(summary(problemsOf(asQuery({ ...taxQuery, include_pending: 'yes' }))), ['invalid_argument include_pending']);
  assert.deepEqual(summary(problemsOf(asQuery({ ...taxQuery, include_unverified: 1 }))), ['invalid_argument include_unverified']);
});

test('계좌와 항목이 문자열이 아니어도 날짜의 문제를 먼저 알린다', () => {
  const problems = problemsOf(asQuery({ ...taxQuery, from: 5, account: 7, metric: null }));

  assert.deepEqual(summary(problems), ['invalid_argument from', 'invalid_argument account', 'invalid_argument metric']);
});
