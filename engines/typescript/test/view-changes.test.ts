import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix, createView, QueryError } from '../src/index.ts';
import type { ChangedCell, DiffGridQuery } from '../src/index.ts';
import { DATE, fakeSource, RATE, valued } from './support/cube-source.ts';
import type { Axes } from './support/cube-source.ts';
import { readContractInput } from './support/datasets.ts';

const AXES: Axes = { accounts: ['a', 'b'], products: ['p', 'q'], combination: ['m'], plate: ['fee'] };
const at = ({ account, product, metric }: ChangedCell) => [account, product ?? '-', metric].join('/');

test('달라진 칸의 목록은 조합 칸이 먼저이고 계좌 단위 칸이 다음이며 각각 격자의 순서이다', () => {
  const source = fakeSource(AXES, () => valued(RATE), [], { changed: (_account, product) => product === 'q' || product === undefined });
  const changes = createView(source).changes({ date: DATE, compare: '2026-01-01' });

  assert.deepStrictEqual(changes.map(at), ['a/q/m', 'b/q/m', 'a/-/fee', 'b/-/fee']);
});

test('계좌 단위 칸에는 상품이 없고 칸마다 두 날짜 비교의 답을 그대로 담는다', () => {
  const source = fakeSource(AXES, () => valued(RATE), [], { changed: (_account, product) => product === undefined });
  const [first] = createView(source).changes({ date: DATE, compare: '2026-01-01' });

  assert.ok(first !== undefined && !('product' in first));
  assert.deepStrictEqual(first.diff, { from_status: 'resolved', to_status: 'resolved', changes: [{ kind: 'added', to: { rule_id: 'now', state: 'exempt' } }] });
});

test('달라진 칸이 없으면 목록이 비어 있다', () => {
  const source = fakeSource(AXES, () => valued(RATE), [], { changed: () => false });

  assert.deepStrictEqual(createView(source).changes({ date: DATE, compare: '2026-01-01' }), []);
});

test('목록도 큐브의 계좌를 적어 넘기고 정부안 포함 여부를 넘긴다', () => {
  const asked: DiffGridQuery[] = [];
  const source = fakeSource(AXES, () => valued(RATE), [], { changed: () => false, asked });

  createView(source).changes({ date: DATE, compare: '2026-01-01', accounts: ['b'], include_pending: true });

  assert.deepStrictEqual(asked, [{ from: '2026-01-01', to: DATE, accounts: ['b'], include_pending: true }]);
});

const matrix = createMatrix(await readContractInput());
const contract = createView(matrix);

test('계약 데이터에서 계좌 단위 항목의 달라진 칸이 상품 없이 나온다', () => {
  const changes = contract.changes({ date: '2026-06-01', compare: '2025-06-01', accounts: ['sample_account_a'] });

  assert.deepStrictEqual(changes.map(at), ['sample_account_a/-/sample_limit']);
});

test('계약 데이터에서 칸마다 두 날짜 비교와 같은 답을 담는다', () => {
  const query = { date: '2026-01-01', compare: '2025-12-31', accounts: ['general', 'isa_brokerage', 'sample_account_d'] };
  const changes = contract.changes(query);

  assert.ok(changes.length > 4);
  for (const { account, product, metric, diff } of changes) {
    const asked = matrix.diff({ from: query.compare, to: query.date, account, ...(product !== undefined && { product }), metric });
    assert.deepStrictEqual(diff, asked, `${account}/${product}/${metric}`);
    assert.ok(diff.changes.length > 0);
  }
});

test('계약 데이터에서 넣지 않은 계좌의 칸은 목록에 없다', () => {
  const changes = contract.changes({ date: '2026-01-01', compare: '2025-12-31', accounts: ['general'] });

  assert.deepStrictEqual(changes.map(at), ['general/kr_stock_kospi/sell_transaction_tax', 'general/kr_stock_kosdaq/sell_transaction_tax']);
});

test('계좌를 적지 않으면 조회일의 기본 선택을 따른다', () => {
  const defaults = contract.cube({ date: '2026-01-01' }).accounts;
  const changes = contract.changes({ date: '2026-01-01', compare: '2025-12-31' });

  assert.ok(changes.length > 0 && changes.every(({ account }) => defaults.includes(account)));
});

test('정부안을 포함해야 나오는 달라진 칸이 있다', () => {
  const query = { date: '2027-01-01', compare: '2026-06-01', accounts: ['sample_account_c'] };

  assert.deepStrictEqual(contract.changes(query).map(at), ['sample_account_c/kr_stock_kospi/sample_fee', 'sample_account_c/kr_stock_kosdaq/sample_fee']);
  assert.deepStrictEqual(contract.changes({ ...query, include_pending: true }).map(at), [
    'sample_account_c/kr_stock_kospi/sample_fee',
    'sample_account_c/kr_stock_kosdaq/sample_fee',
    'sample_account_c/us_stock/sample_fee',
  ]);
});

test('잘못된 비교 기준일은 invalid_date 이고 키는 from 이다', () => {
  assert.throws(
    () => contract.changes({ date: DATE, compare: 'x' }),
    (error) => error instanceof QueryError && error.problems.length === 1 && error.problems[0]?.code === 'invalid_date' && 'key' in error.problems[0] && error.problems[0].key === 'from',
  );
});
