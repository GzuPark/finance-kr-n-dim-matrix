import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMatrix, createView, QueryError } from '../src/index.ts';
import type { CubeCell, DiffGridQuery } from '../src/index.ts';
import { DATE, fakeSource, RATE, UNKNOWN, valued } from './support/cube-source.ts';
import type { Axes } from './support/cube-source.ts';
import { readContractInput } from './support/datasets.ts';

const COMPARE = '2026-01-01';
const AXES: Axes = { accounts: ['a', 'b'], products: ['p', 'q'], combination: ['m', 'n'], plate: ['fee'] };
const keyOf = ({ account, product, metric }: Pick<CubeCell, 'account' | 'product' | 'metric'>) => [account, product ?? '-', metric].join('/');
const changedKeys = (cells: readonly CubeCell[]) => cells.filter((cell) => cell.changed).map(keyOf);

test('비교 기준일이 없으면 모든 칸이 달라지지 않았고 두 날짜 비교를 묻지 않는다', () => {
  const cube = createView(fakeSource(AXES, () => valued(RATE))).cube({ date: DATE });

  assert.ok(cube.cells.length > 0 && cube.cells.every((cell) => cell.changed === false));
});

test('비교 기준일을 주면 두 날짜 비교를 한 번 묻고 넣은 계좌를 그대로 넘긴다', () => {
  const asked: DiffGridQuery[] = [];
  const source = fakeSource(AXES, () => valued(RATE), [], { changed: () => false, asked });

  createView(source).cube({ date: DATE, compare: COMPARE, accounts: ['b'] });

  assert.deepStrictEqual(asked, [{ from: COMPARE, to: DATE, accounts: ['b'] }]);
});

test('계좌를 적지 않아도 두 날짜 비교에는 큐브의 계좌를 적어 넘기고 정부안 포함 여부도 넘긴다', () => {
  const asked: DiffGridQuery[] = [];
  const source = fakeSource(AXES, () => valued(RATE), [], { changed: () => false, asked });

  createView(source).cube({ date: DATE, compare: COMPARE, include_pending: true });

  assert.deepStrictEqual(asked, [{ from: COMPARE, to: DATE, accounts: ['a', 'b'], include_pending: true }]);
});

test('칸은 두 날짜 비교가 변화를 돌려준 것만 달라진 칸이다', () => {
  const comparison = { changed: (account: string, product: string | undefined, metric: string) => account === 'b' && (product === 'q' || product === undefined) && metric !== 'm' };
  const cube = createView(fakeSource(AXES, () => valued(RATE), [], comparison)).cube({ date: DATE, compare: COMPARE });

  assert.deepStrictEqual(changedKeys(cube.cells), ['b/q/n']);
});

test('계좌 단위 항목의 칸도 달라졌는지가 같은 규칙으로 정해지고 판은 단면에만 있다', () => {
  const comparison = { changed: (account: string, product: string | undefined) => account === 'b' && product === undefined };
  const view = createView(fakeSource(AXES, () => valued(RATE), [], comparison));

  const cube = view.cube({ date: DATE, compare: COMPARE, view: { mode: 'slice', axis: 'account', id: 'b' } });

  assert.deepStrictEqual(changedKeys(cube.cells), ['b/-/fee']);
});

test('비교 기준일이 날짜와 같아도 두 날짜 비교의 답을 따른다', () => {
  const cube = createView(fakeSource(AXES, () => valued(RATE), [], { changed: () => false })).cube({ date: DATE, compare: DATE });

  assert.deepStrictEqual(changedKeys(cube.cells), []);
});

test('비교 기준일을 주어도 칸의 나머지 모양은 그대로이다', () => {
  const view = createView(fakeSource(AXES, () => valued(RATE), [], { changed: () => true }));

  const plain = view.cube({ date: DATE }).cells.map(({ changed, ...rest }) => rest);
  const compared = view.cube({ date: DATE, compare: COMPARE }).cells.map(({ changed, ...rest }) => rest);

  assert.deepStrictEqual(compared, plain);
});

const GONE: Axes = { accounts: ['a'], products: ['p'], combination: ['m', 'gone'], plate: ['fee', 'idle'] };
const answer = (_account: string, _product: string | undefined, metric: string) => (metric === 'gone' || metric === 'idle' ? UNKNOWN : valued(RATE));

test('규칙이 없는 항목도 달라진 칸이 있으면 큐브에 남는다', () => {
  const comparison = { changed: (_account: string, _product: string | undefined, metric: string) => metric === 'gone' || metric === 'idle' };
  const cube = createView(fakeSource(GONE, answer, [], comparison)).cube({ date: DATE, compare: COMPARE });

  assert.deepStrictEqual(cube.sliceable, { account: ['a'], product: ['p'], metric: ['m', 'gone', 'fee', 'idle'] });
  assert.deepStrictEqual(changedKeys(cube.cells), ['a/p/gone']);
  assert.deepStrictEqual(
    createView(fakeSource(GONE, answer, [], comparison)).cube({ date: DATE, compare: COMPARE, view: { mode: 'slice', axis: 'account', id: 'a' } }).cells.filter((cell) => !cell.dimmed && cell.changed).map(keyOf),
    ['a/p/gone', 'a/-/idle'],
  );
});

test('규칙이 없고 달라진 칸도 없는 항목은 비교 기준일이 있어도 빠진다', () => {
  const cube = createView(fakeSource(GONE, answer, [], { changed: () => false })).cube({ date: DATE, compare: COMPARE });

  assert.deepStrictEqual(cube.sliceable.metric, ['m', 'fee']);
});

const contractInput = await readContractInput();
const contract = createView(createMatrix(contractInput));
const BOUNDARY = { compare: '2025-12-31', date: '2026-01-01', accounts: ['general', 'isa_brokerage', 'sample_account_a'] };

test('계약 데이터에서 달라진 칸은 이웃한 두 날짜를 비교해 변화가 있는 칸이다', () => {
  const cube = contract.cube(BOUNDARY);

  assert.deepStrictEqual(changedKeys(cube.cells), [
    'general/kr_stock_kospi/sell_transaction_tax',
    'general/kr_stock_kosdaq/sell_transaction_tax',
    'isa_brokerage/kr_stock_kospi/sell_transaction_tax',
    'isa_brokerage/kr_stock_kosdaq/sell_transaction_tax',
  ]);
});

test('큐브에 넣지 않은 계좌의 칸은 달라졌어도 표시되지 않는다', () => {
  const cube = contract.cube({ ...BOUNDARY, accounts: ['general'] });

  assert.deepStrictEqual(changedKeys(cube.cells), ['general/kr_stock_kospi/sell_transaction_tax', 'general/kr_stock_kosdaq/sell_transaction_tax']);
});

test('계약 데이터에서 같은 날을 비교하면 달라진 칸이 없다', () => {
  assert.deepStrictEqual(changedKeys(contract.cube({ ...BOUNDARY, compare: BOUNDARY.date }).cells), []);
});

test('계약 데이터에서 날짜가 지나며 없어진 계좌 단위 규칙의 항목은 달라진 칸으로 큐브에 남는다', () => {
  const when = { date: '2026-06-01', compare: '2025-06-01', accounts: ['sample_account_a'] };

  assert.ok(!contract.cube({ date: when.date, accounts: when.accounts }).sliceable.metric.includes('sample_limit'));
  const cube = contract.cube({ ...when, view: { mode: 'slice', axis: 'metric', id: 'sample_limit' } });
  assert.deepStrictEqual(cube.cells.filter((cell) => !cell.dimmed).map((cell) => [keyOf(cell), cell.changed, cell.shape]), [['sample_account_a/-/sample_limit', true, 'empty']]);
});

const problemsOf = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    assert.ok(error instanceof QueryError, 'QueryError 가 아닌 것이 던져짐');
    return error.problems.map((problem) => [problem.code, 'key' in problem ? problem.key : undefined]);
  }
  return assert.fail('던져지지 않음');
};

test('잘못된 비교 기준일은 invalid_date 이고 키는 from 이다', () => {
  assert.deepStrictEqual(problemsOf(() => contract.cube({ date: DATE, compare: '2026-02-30' })), [['invalid_date', 'from']]);
});

test('날짜와 비교 기준일이 함께 틀리면 오류 하나에 날짜의 문제가 먼저, 비교 기준일의 문제가 다음에 담긴다', () => {
  assert.deepStrictEqual(problemsOf(() => contract.cube({ date: 'x', compare: 'y' })), [
    ['invalid_date', 'date'],
    ['invalid_date', 'from'],
  ]);
});

test('계좌와 비교 기준일과 보기가 함께 틀리면 이 차례로 한 오류에 담긴다', () => {
  assert.deepStrictEqual(problemsOf(() => contract.cube({ date: DATE, accounts: ['nope'], compare: 'y', view: { mode: 'slice' } as never })), [
    ['unknown_id', undefined],
    ['invalid_date', 'from'],
    ['invalid_argument', 'view'],
  ]);
});

test('단면의 표도 달라진 칸이 있는 항목은 규칙이 없어도 담고 없는 항목은 뺀다', () => {
  const comparison = { changed: (_account: string, _product: string | undefined, metric: string) => metric === 'gone' };
  const view = createView(fakeSource(GONE, answer, [], comparison));

  const slice = view.slice({ date: DATE, compare: COMPARE, axis: 'account', id: 'a' });

  assert.deepStrictEqual(slice.combination?.columns.map((column) => column.id), ['m', 'gone']);
  assert.deepStrictEqual(slice.account?.columns.map((column) => column.id), ['fee']);
});
