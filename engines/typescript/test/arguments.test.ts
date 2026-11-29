import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix, DataError, QueryError } from '../src/index.ts';
import type { CellQuery, QueryProblem } from '../src/index.ts';
import { readContractInput } from './support/datasets.ts';

const matrix = createMatrix(await readContractInput());

const taxQuery: CellQuery = { date: '2026-01-01', account: 'general', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' };
const limitQuery: CellQuery = { date: '2025-06-01', account: 'sample_account_a', metric: 'sample_limit' };

function problemsOf(query: CellQuery): readonly QueryProblem[] {
  try {
    matrix.cell(query);
  } catch (error) {
    assert.ok(error instanceof QueryError, 'throws a QueryError');
    return error.problems;
  }
  assert.fail('cell did not throw');
}

const codesOf = (problems: readonly QueryProblem[]) => problems.map((problem) => problem.code);

test('달력에 없거나 형식이 다른 날짜는 invalid_date 로 알린다', () => {
  for (const date of ['2025-02-30', '2025-04-31', '2025-13-01', '2025-00-10', '2025-01-00', '2025-1-1', '20250101', ' 2025-01-01', '2025-01-01T00:00', '']) {
    const problems = problemsOf({ ...taxQuery, date });

    assert.deepEqual(
      problems.map(({ code }) => code),
      ['invalid_date'],
      date,
    );
    assert.equal((problems[0] as { date: string }).date, date);
  }
});

test('윤년의 2월 29일은 날짜로 받고 윤년이 아닌 해의 2월 29일은 받지 않는다', () => {
  assert.doesNotThrow(() => matrix.cell({ ...taxQuery, date: '2024-02-29' }));
  assert.doesNotThrow(() => matrix.cell({ ...taxQuery, date: '2000-02-29' }));
  assert.deepEqual(codesOf(problemsOf({ ...taxQuery, date: '2025-02-29' })), ['invalid_date']);
  assert.deepEqual(codesOf(problemsOf({ ...taxQuery, date: '2100-02-29' })), ['invalid_date']);
});

test('없는 계좌는 unknown_id 로 종류와 ID 를 알린다', () => {
  const problems = problemsOf({ ...taxQuery, account: 'no_such_account' });

  assert.deepEqual(
    problems.map((problem) => problem.code === 'unknown_id' && [problem.kind, problem.id]),
    [['account', 'no_such_account']],
  );
});

test('없는 항목은 unknown_id 로 알린다', () => {
  const problems = problemsOf({ ...taxQuery, metric: 'no_such_metric' });

  assert.deepEqual(
    problems.map((problem) => problem.code === 'unknown_id' && [problem.kind, problem.id]),
    [['metric', 'no_such_metric']],
  );
});

test('조합 단위 항목에 없는 상품을 주면 unknown_id 로 알린다', () => {
  const problems = problemsOf({ ...taxQuery, product: 'no_such_product' });

  assert.deepEqual(
    problems.map((problem) => problem.code === 'unknown_id' && [problem.kind, problem.id]),
    [['product', 'no_such_product']],
  );
});

test('계좌 단위 항목에 상품을 주면 product_not_allowed 로 알린다', () => {
  const problems = problemsOf({ ...limitQuery, product: 'us_stock' });

  assert.deepEqual(codesOf(problems), ['product_not_allowed']);
});

test('계좌 단위 항목에 없는 상품을 주어도 product_not_allowed 만 알린다', () => {
  assert.deepEqual(codesOf(problemsOf({ ...limitQuery, product: 'no_such_product' })), ['product_not_allowed']);
});

test('조합 단위 항목에 상품을 주지 않으면 product_required 로 알린다', () => {
  const { product: _product, ...withoutProduct } = taxQuery;

  assert.deepEqual(codesOf(problemsOf(withoutProduct)), ['product_required']);
});

test('없는 항목이면 상품 규칙은 따지지 않는다', () => {
  const { product: _product, ...withoutProduct } = taxQuery;

  assert.deepEqual(codesOf(problemsOf({ ...withoutProduct, metric: 'no_such_metric' })), ['unknown_id']);
  assert.deepEqual(codesOf(problemsOf({ ...limitQuery, product: 'us_stock', metric: 'no_such_metric' })), ['unknown_id']);
});

test('찾은 문제를 하나의 QueryError 에 모두 담는다', () => {
  const problems = problemsOf({ date: '2025-02-30', account: 'no_such_account', product: 'us_stock', metric: 'sample_limit' });

  assert.deepEqual(codesOf(problems), ['invalid_date', 'unknown_id', 'product_not_allowed']);
});

const asQuery = (value: unknown): CellQuery => value as CellQuery;

const invalidArguments = (problems: readonly QueryProblem[]) =>
  problems.map((problem) => (problem.code === 'invalid_argument' ? problem.key : problem.code));

test('날짜, 계좌, 항목이 문자열이 아니면 invalid_argument 로 키를 알린다', () => {
  for (const key of ['date', 'account', 'metric'] as const) {
    for (const value of [['2025-06-01'], 20250601, null, undefined, { toString: () => 'general' }]) {
      const problems = problemsOf(asQuery({ ...taxQuery, [key]: value }));

      assert.deepEqual(invalidArguments(problems), [key], `${key}: ${String(value)}`);
    }
  }
});

test('상품이 있는데 문자열이 아니면 invalid_argument 만 알린다', () => {
  for (const value of [5, null, ['kr_stock_kospi'], false]) {
    assert.deepEqual(invalidArguments(problemsOf(asQuery({ ...taxQuery, product: value }))), ['product'], String(value));
    assert.deepEqual(invalidArguments(problemsOf(asQuery({ ...limitQuery, product: value }))), ['product'], String(value));
  }
});

test('정부안과 미검증 포함이 불리언이 아니면 invalid_argument 로 알린다', () => {
  for (const key of ['include_pending', 'include_unverified'] as const) {
    for (const value of ['false', 'true', 0, 1, null, []]) {
      assert.deepEqual(invalidArguments(problemsOf(asQuery({ ...taxQuery, [key]: value }))), [key], `${key}: ${JSON.stringify(value)}`);
    }
  }
});

test('불리언이 아닌 포함 여부는 정부안이나 미검증 규칙을 끌어들이지 않는다', () => {
  assert.throws(() => matrix.cell(asQuery({ ...taxQuery, date: '2027-06-01', account: 'sample_account_a', product: 'kr_stock_kospi', metric: 'sample_fee', include_pending: 'false' })), QueryError);
});

test('인자 하나가 틀려도 다른 인자의 문제를 함께 알린다', () => {
  const problems = problemsOf(asQuery({ date: ['2025-06-01'], account: 'no_such_account', product: 5, metric: 'sample_fee', include_pending: 'yes' }));

  assert.deepEqual(invalidArguments(problems), ['date', 'unknown_id', 'product', 'include_pending']);
});

test('항목이 없어도 없는 상품은 함께 알린다', () => {
  const problems = problemsOf({ ...taxQuery, metric: 'no_such_metric', product: 'no_such_product' });

  assert.deepEqual(
    problems.map((problem) => problem.code === 'unknown_id' && [problem.kind, problem.id]),
    [
      ['metric', 'no_such_metric'],
      ['product', 'no_such_product'],
    ],
  );
});

test('항목이 문자열이 아니어도 없는 상품은 함께 알린다', () => {
  const problems = problemsOf(asQuery({ ...taxQuery, metric: 5, product: 'no_such_product' }));

  assert.deepEqual(invalidArguments(problems), ['metric', 'unknown_id']);
});

test('문제는 날짜, 계좌, 항목, 상품의 순서로 알린다', () => {
  const problems = problemsOf({ date: '2025-02-30', account: 'no_such_account', metric: 'no_such_metric', product: 'no_such_product' });

  assert.deepEqual(
    problems.map((problem) => (problem.code === 'unknown_id' ? problem.kind : problem.code)),
    ['invalid_date', 'account', 'metric', 'product'],
  );
});

test('상품이 없는 조합 단위 항목의 문제는 항목 뒤에 알린다', () => {
  const { product: _product, ...withoutProduct } = taxQuery;

  const problems = problemsOf({ ...withoutProduct, date: '2025-02-30', account: 'no_such_account' });

  assert.deepEqual(codesOf(problems), ['invalid_date', 'unknown_id', 'product_required']);
});

test('2026-01-01 뒤에 줄바꿈과 글자가 붙은 날짜는 invalid_date 로 알린다', () => {
  assert.deepEqual(codesOf(problemsOf({ ...taxQuery, date: '2026-01-01\nxx' })), ['invalid_date']);
  assert.deepEqual(codesOf(problemsOf({ ...taxQuery, date: 'xx\n2026-01-01' })), ['invalid_date']);
});

test('문제마다 사람이 읽을 설명이 있고 오류의 메시지에 모두 들어간다', () => {
  try {
    matrix.cell({ ...taxQuery, date: '2025-02-30', account: 'no_such_account' });
    assert.fail('cell did not throw');
  } catch (error) {
    assert.ok(error instanceof QueryError);
    assert.equal(error.name, 'QueryError');
    assert.match(error.message, /2025-02-30/);
    assert.match(error.message, /no_such_account/);
    assert.ok(error.problems.every((problem) => problem.message.length > 0));
  }
});

test('문제 없이는 QueryError 를 만들 수 없다', () => {
  const problem: QueryProblem = { code: 'product_required', metric: 'sell_transaction_tax', message: 'x' };

  // @ts-expect-error
  const empty = new QueryError([]);

  assert.deepEqual(new QueryError([problem]).problems, [problem]);
  assert.ok(empty instanceof QueryError);
});

test('쓸 수 없는 데이터는 QueryError 가 아니라 DataError 로 알린다', async () => {
  const input = await readContractInput();

  assert.throws(
    () => createMatrix({ ...input, sources: null }),
    (error) => error instanceof DataError && !(error instanceof QueryError),
  );
});

test('올바른 인자는 아무것도 던지지 않는다', () => {
  assert.doesNotThrow(() => matrix.cell(taxQuery));
  assert.doesNotThrow(() => matrix.cell(limitQuery));
});
