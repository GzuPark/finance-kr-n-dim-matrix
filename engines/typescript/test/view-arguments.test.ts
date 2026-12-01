import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix, createView, QueryError } from '../src/index.ts';
import type { DisplayQuery, TableQuery, ViewSource } from '../src/index.ts';
import { readContractInput } from './support/datasets.ts';

const matrix = createMatrix(await readContractInput());
const view = createView(matrix);

const cell = { date: '2026-06-01', account: 'sample_account_e', product: 'sample_p_plain', metric: 'sample_display' } as const;
const asQuery = (situation: unknown): DisplayQuery => ({ ...cell, situation }) as DisplayQuery;
const asTable = (situation: unknown): TableQuery => ({ date: cell.date, situation, cells: [cell] }) as TableQuery;

const problemsOf = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    assert.ok(error instanceof QueryError, 'QueryError 가 아닌 것이 던져짐');
    return error.problems.map(({ code, key, kind }: { code: string; key?: string; kind?: string }) => ({ code, key, kind }));
  }
  return assert.fail('던져지지 않음');
};

const SITUATION_PROBLEM = { code: 'invalid_argument', key: 'situation', kind: undefined };

test('고를 수 있는 상황은 기준금액 초과 분리과세 하나이다', () => {
  assert.deepStrictEqual(view.situations, ['pension_over_threshold_separate']);
});

test('고를 수 있는 상황의 목록을 바꿔도 다음에 읽는 목록이 바뀌지 않는다', () => {
  (view.situations as string[]).push('non_annuity_withdrawal');

  assert.deepStrictEqual(view.situations, ['pension_over_threshold_separate']);
});

test('상황을 적지 않거나 undefined 로 적으면 기본 가정이다', () => {
  assert.deepStrictEqual(view.display(asQuery(undefined)), view.display(cell));
});

for (const bad of ['non_annuity_withdrawal', 'unknown_situation', '', null, 7, true, {}]) {
  test(`상황이 ${JSON.stringify(bad)} 이면 situation 의 인자 오류이다`, () => {
    assert.deepStrictEqual(problemsOf(() => view.display(asQuery(bad))), [SITUATION_PROBLEM]);
  });
}

test('고를 수 없는 상황은 칸 조회의 잘못을 가린다', () => {
  const query = { ...asQuery('non_annuity_withdrawal'), account: 'no_such_account' };

  assert.deepStrictEqual(problemsOf(() => view.display(query)), [SITUATION_PROBLEM]);
});

test('상황이 올바르면 칸 조회의 오류가 그대로 나온다', () => {
  const query = { ...cell, account: 'no_such_account' };

  assert.deepStrictEqual(problemsOf(() => view.display(query)), [{ code: 'unknown_id', key: undefined, kind: 'account' }]);
});

test('표도 잘못된 상황을 알린다', () => {
  assert.deepStrictEqual(problemsOf(() => view.displayTable(asTable('non_annuity_withdrawal'))), [SITUATION_PROBLEM]);
});

test('표의 고를 수 없는 상황은 칸의 잘못을 가린다', () => {
  const query = { ...asTable(null), cells: [{ ...cell, metric: 'no_such_metric' }] };

  assert.deepStrictEqual(problemsOf(() => view.displayTable(query)), [SITUATION_PROBLEM]);
});

const ACCOUNT_PROBLEM = { code: 'invalid_argument', key: 'account', kind: undefined };
const METRIC_PROBLEM = { code: 'invalid_argument', key: 'metric', kind: undefined };

for (const missing of [null, undefined]) {
  test(`표의 칸이 ${missing} 이면 계좌와 지표의 문제를 알린다`, () => {
    const query = { date: cell.date, cells: [missing] } as unknown as TableQuery;

    assert.deepStrictEqual(problemsOf(() => view.displayTable(query)), [ACCOUNT_PROBLEM, METRIC_PROBLEM]);
  });

  test(`표의 칸이 ${missing} 이고 상황도 틀리면 상황의 문제가 마지막이다`, () => {
    const query = { date: cell.date, situation: 'non_annuity_withdrawal', cells: [missing] } as unknown as TableQuery;

    assert.deepStrictEqual(problemsOf(() => view.displayTable(query)), [ACCOUNT_PROBLEM, METRIC_PROBLEM, SITUATION_PROBLEM]);
  });
}

test('Matrix 가 아닌 가짜 원천으로도 만들 수 있다', () => {
  const fake: ViewSource = {
    taxonomy: { accounts: [], products: [], metrics: [], components: [{ id: 'income_tax', name: '가짜 소득세' }] },
    grid: () => assert.fail('이 테스트는 격자를 읽지 않는다'),
    ruled: () => assert.fail('이 테스트는 격자를 읽지 않는다'),
    cell: () => ({ status: 'resolved', entries: [{ rule_id: 'fake_1', component: 'income_tax', state: 'value', value: { type: 'rate', rate: '0.5', base: 'dividend' } }] }),
    rule: () => ({
      id: 'fake_1',
      accounts: ['a'],
      metric: 'm',
      state: 'value',
      value: { type: 'rate', rate: '0.5', base: 'dividend' },
      effective_from: '2026-01-01',
      effective_to: null,
      date_basis: 'enforcement',
      legal_status: 'enacted',
      review_status: 'verified',
    }),
  };

  assert.deepStrictEqual(createView(fake).display(cell), { kind: 'rate', text: '50%' });
});

const VIEW_PROBLEM = { code: 'invalid_argument', key: 'view', kind: undefined };
const DATE_PROBLEM = { code: 'invalid_date', key: 'date', kind: undefined };

test('큐브의 날짜와 보기가 함께 틀리면 타입이 틀린 보기의 문제만 담긴다', () => {
  const query = { date: 'not-a-date', view: { mode: 'slice', axis: 'x', id: 1 } } as unknown as Parameters<typeof view.cube>[0];

  assert.deepStrictEqual(problemsOf(() => view.cube(query)), [VIEW_PROBLEM]);
});

const AXIS_PROBLEM = { code: 'invalid_argument', key: 'axis', kind: undefined };
const ID_PROBLEM = { code: 'invalid_argument', key: 'id', kind: undefined };

test('단면의 날짜와 축과 id 와 상황이 함께 틀리면 타입이 틀린 축, id, 상황의 문제만 담긴다', () => {
  const query = { date: 'not-a-date', axis: 'x', id: 1, situation: 'nope' } as unknown as Parameters<typeof view.slice>[0];

  assert.deepStrictEqual(problemsOf(() => view.slice(query)), [AXIS_PROBLEM, ID_PROBLEM, SITUATION_PROBLEM]);
});

test('표의 칸이 목록이 아니면 cells 의 인자 오류이다', () => {
  const query = { date: cell.date, cells: 'general' } as unknown as TableQuery;

  assert.deepStrictEqual(problemsOf(() => view.displayTable(query)), [{ code: 'invalid_argument', key: 'cells', kind: undefined }]);
});

test('표의 칸 가운데 모양이 틀린 첫 칸을 그 키로 알린다', () => {
  const good = { account: cell.account, ...(cell.product !== undefined && { product: cell.product }), metric: cell.metric };
  const keys = (cells: unknown) => problemsOf(() => view.displayTable({ date: cell.date, cells } as unknown as TableQuery)).map((problem) => problem.key);

  assert.deepStrictEqual(keys([good, null, { account: 1 }]), ['account', 'metric']);
  assert.deepStrictEqual(keys([{ account: cell.account }]), ['metric']);
  assert.deepStrictEqual(keys([{ account: cell.account, metric: cell.metric, product: 1 }]), ['product']);
});

const keysOf = (table: unknown) => problemsOf(() => view.displayTable(table as TableQuery)).map((problem) => problem.key);

test('표의 칸이 목록이 아니어도 다른 키의 타입을 함께 알린다', () => {
  assert.deepStrictEqual(keysOf({ date: cell.date, cells: 'x', include_pending: 'yes', situation: 'nope' }), ['cells', 'include_pending', 'situation']);
});

test('표의 칸이 없어도 공통 키의 타입을 검사한다', () => {
  assert.deepStrictEqual(keysOf({ date: 5, cells: [] }), ['date']);
  assert.deepStrictEqual(keysOf({ date: cell.date, cells: [], include_unverified: 'no' }), ['include_unverified']);
});

test('표는 칸을 조회하기 전에 모든 칸의 모양을 본다', () => {
  assert.deepStrictEqual(keysOf({ date: cell.date, cells: [{ account: 'no_such_account', metric: cell.metric }, { account: 1 }] }), ['account', 'metric']);
});
