import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createEngine, createMatrix, QueryError } from '../src/index.ts';
import type { CubeCell, CubeView, EngineState } from '../src/index.ts';
import { readContractInput, readRealInput } from './support/datasets.ts';

const BEFORE = '2025-12-31';
const AFTER = '2026-01-01';
const EMPTY_DAY = '2024-12-31';
const matrix = createMatrix(await readContractInput());

function engineWithHeard(date = BEFORE) {
  const engine = createEngine(matrix, { date });
  const heard: EngineState[] = [];
  engine.subscribe((state) => heard.push(state));
  return { engine, heard };
}

const keyOf = ({ account, product, metric }: Pick<CubeCell, 'account' | 'product' | 'metric'>) => [account, product ?? '-', metric].join('/');
const changedKeys = (cube: { readonly cells: readonly CubeCell[] }) => cube.cells.filter((cell) => cell.changed).map(keyOf);
const metricOnSlice: CubeView = { mode: 'slice', axis: 'metric', id: 'sell_transaction_tax' };

test('처음에는 비교 기준일이 없고 달라진 칸의 목록이 비어 있다', () => {
  const { engine } = engineWithHeard();

  assert.equal(engine.state.compareDate, undefined);
  assert.ok(!('compareDate' in engine.state));
  assert.deepStrictEqual(engine.changes(), []);
});

test('비교 기준일을 정하면 달라진 칸이 큐브에 표시되고 한 번 알린다', () => {
  const { engine, heard } = engineWithHeard(AFTER);
  engine.setAccounts(['general', 'isa_brokerage']);
  heard.length = 0;

  engine.setCompareDate(BEFORE);

  assert.equal(engine.state.compareDate, BEFORE);
  assert.deepStrictEqual(changedKeys(engine.cube), [
    'general/kr_stock_kospi/sell_transaction_tax',
    'general/kr_stock_kosdaq/sell_transaction_tax',
    'isa_brokerage/kr_stock_kospi/sell_transaction_tax',
    'isa_brokerage/kr_stock_kosdaq/sell_transaction_tax',
  ]);
  assert.equal(heard.length, 1);
});

test('비교 기준일을 없애면 표시가 사라지고 상태에 키가 없다', () => {
  const { engine, heard } = engineWithHeard(AFTER);
  engine.setCompareDate(BEFORE);
  heard.length = 0;

  engine.setCompareDate(undefined);

  assert.ok(!('compareDate' in engine.state));
  assert.deepStrictEqual(changedKeys(engine.cube), []);
  assert.deepStrictEqual(engine.changes(), []);
  assert.equal(heard.length, 1);
});

test('같은 비교 기준일로 바꾸면 알리지 않는다', () => {
  const { engine, heard } = engineWithHeard(AFTER);
  engine.setCompareDate(BEFORE);
  heard.length = 0;
  const { state, cube } = engine;

  engine.setCompareDate(BEFORE);
  engine.setCompareDate(BEFORE);

  assert.equal(engine.state, state);
  assert.equal(engine.cube, cube);
  assert.deepStrictEqual(heard, []);
  engine.setCompareDate(undefined);
  heard.length = 0;
  engine.setCompareDate(undefined);
  assert.deepStrictEqual(heard, []);
});

test('잘못된 비교 기준일은 QueryError 로 던지고 상태와 큐브를 그대로 둔다', () => {
  const { engine, heard } = engineWithHeard(AFTER);
  const { state, cube } = engine;

  assert.throws(() => engine.setCompareDate('nope'), (error) => error instanceof QueryError && error.problems.some((problem) => problem.code === 'invalid_date' && problem.key === 'from'));

  assert.equal(engine.state, state);
  assert.equal(engine.cube, cube);
  assert.deepStrictEqual(heard, []);
});

test('조회일을 바꾸면 비교 기준일은 그대로이고 달라진 칸이 다시 정해진다', () => {
  const { engine } = engineWithHeard(AFTER);
  engine.setCompareDate(BEFORE);
  assert.ok(changedKeys(engine.cube).length > 0);

  engine.setDate('2026-06-01');
  assert.equal(engine.state.compareDate, BEFORE);
  assert.ok(changedKeys(engine.cube).includes('general/kr_stock_kospi/sell_transaction_tax'));
  assert.ok(changedKeys(engine.cube).includes('sample_account_e/sample_p_sit_a/sample_display'));

  engine.setDate(BEFORE);
  assert.deepStrictEqual(changedKeys(engine.cube), []);
});

test('비교 기준일을 바꿔도 단면이 성립하면 남고 아니면 전체로 돌아가며 알림은 한 번이다', () => {
  const { engine, heard } = engineWithHeard(AFTER);
  engine.setView(metricOnSlice);
  heard.length = 0;

  engine.setCompareDate(BEFORE);
  assert.deepStrictEqual(engine.state.view, metricOnSlice);
  assert.equal(heard.length, 1);

  engine.setDate(EMPTY_DAY);
  assert.deepStrictEqual(engine.state.view, { mode: 'full' });
});

test('달라진 칸만 있는 항목의 단면은 비교 기준일을 정해야 성립한다', () => {
  const { engine } = engineWithHeard('2026-06-01');
  engine.setAccounts(['sample_account_a']);
  const limit: CubeView = { mode: 'slice', axis: 'metric', id: 'sample_limit' };
  assert.throws(() => engine.setView(limit), QueryError);

  engine.setCompareDate('2025-06-01');
  engine.setView(limit);
  assert.deepStrictEqual(engine.state.view, limit);

  engine.setCompareDate(undefined);
  assert.deepStrictEqual(engine.state.view, { mode: 'full' });
});

test('달라진 칸의 목록은 상태의 날짜와 비교 기준일과 넣은 계좌로 읽는다', () => {
  const { engine } = engineWithHeard(AFTER);
  engine.setCompareDate(BEFORE);
  engine.setAccounts(['general']);

  assert.deepStrictEqual(
    engine.changes().map(({ account, product, metric }) => [account, product, metric]),
    [
      ['general', 'kr_stock_kospi', 'sell_transaction_tax'],
      ['general', 'kr_stock_kosdaq', 'sell_transaction_tax'],
    ],
  );
  assert.equal(engine.changes().length, changedKeys(engine.cube).length);
});

test('단면의 표에는 달라진 칸이 따라온다', () => {
  const { engine } = engineWithHeard(AFTER);
  engine.setAccounts(['general']);
  engine.setView({ mode: 'slice', axis: 'account', id: 'general' });
  assert.ok(!('changed' in (engine.slice()?.combination ?? {})));

  engine.setCompareDate(BEFORE);

  const table = engine.slice()?.combination;
  const rows = table?.rows.map((row) => row.id) ?? [];
  const columns = table?.columns.map((column) => column.id) ?? [];
  assert.equal(table?.changed?.[rows.indexOf('kr_stock_kospi')]?.[columns.indexOf('sell_transaction_tax')], true);
  assert.equal(table?.changed?.[rows.indexOf('us_stock')]?.[columns.indexOf('sell_transaction_tax')], false);
});

const real = createMatrix(await readRealInput());
const SELL_TAX = real.taxonomy.metrics.find(({ name }) => name === '매도 거래세')!.id;

test('실제 데이터에서 2025-12-31 과 2026-01-01 을 비교하면 매도 거래세의 칸이 강조된다', () => {
  const engine = createEngine(real, { date: AFTER });

  engine.setCompareDate(BEFORE);

  // data/rules/transaction-tax.json 의 세율이 이 날 바뀌는 규칙이 걸린 계좌와 상품이다.
  const expected = ['general', 'isa_brokerage', 'isa_brokerage_special'].flatMap((account) => ['kr_stock_kospi', 'kr_stock_kosdaq'].map((product) => `${account}/${product}/${SELL_TAX}`));
  assert.deepStrictEqual(changedKeys(engine.cube), expected);
});

test('실제 데이터에서 같은 경계에서 연금저축과 IRP 의 계좌 단위 칸도 목록에는 있지만 큐브는 그리지 않는다', () => {
  const engine = createEngine(real, { date: AFTER });
  engine.setCompareDate(BEFORE);
  const settlement = real.taxonomy.metrics.find(({ name }) => name === '정산·인출 세금')!.id;

  const listed = engine.changes().map(({ account, product, metric }) => [account, product ?? '-', metric].join('/'));

  assert.deepStrictEqual(listed.slice(0, 6), changedKeys(engine.cube));
  assert.deepStrictEqual(listed.slice(6), [`pension_savings/-/${settlement}`, `irp/-/${settlement}`]);
});

test('실제 데이터에서 같은 날을 비교하면 강조되는 칸이 없다', () => {
  const engine = createEngine(real, { date: AFTER });

  engine.setCompareDate(AFTER);

  assert.deepStrictEqual(changedKeys(engine.cube), []);
  assert.deepStrictEqual(engine.changes(), []);
});

