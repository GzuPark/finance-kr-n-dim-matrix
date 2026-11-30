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

test('조회일을 바꾸면 그 날짜의 큐브를 보이고 상태가 바뀌며 한 번 알린다', () => {
  const { engine, heard } = engineWithHeard();

  engine.setDate(AFTER);

  assert.equal(engine.state.date, AFTER);
  assert.deepStrictEqual(engine.cube, createEngine(matrix, { date: AFTER }).cube);
  assert.deepStrictEqual(heard.map((state) => state.date), [AFTER]);
  assert.equal(heard[0], engine.state);
});

test('같은 조회일로 바꾸면 아무것도 바뀌지 않고 알리지 않는다', () => {
  const { engine, heard } = engineWithHeard();
  const { state, cube } = engine;

  engine.setDate(BEFORE);

  assert.equal(engine.state, state);
  assert.equal(engine.cube, cube);
  assert.deepStrictEqual(heard, []);
});

test('잘못된 조회일은 QueryError 로 던지고 상태와 큐브를 그대로 둔다', () => {
  const { engine, heard } = engineWithHeard();
  engine.setView(metricOnSlice);
  heard.length = 0;
  const { state, cube } = engine;

  assert.throws(() => engine.setDate('2026-02-30'), QueryError);

  assert.equal(engine.state, state);
  assert.equal(engine.cube, cube);
  assert.deepStrictEqual(heard, []);
});

test('계좌를 고르기 전에는 조회일의 기본 선택을 따른다', () => {
  const { engine } = engineWithHeard();
  assert.ok(!engine.state.accounts.includes('sample_account_e'));

  engine.setDate(AFTER);
  assert.ok(engine.state.accounts.includes('sample_account_e'));
  assert.deepStrictEqual(engine.cube.accounts, engine.state.accounts);

  engine.setDate(BEFORE);
  assert.ok(!engine.state.accounts.includes('sample_account_e'));
});

test('계좌를 고른 뒤에는 조회일을 바꿔도 고른 계좌가 남는다', () => {
  const { engine } = engineWithHeard();
  engine.setAccounts(['general']);

  engine.setDate(AFTER);
  assert.deepStrictEqual(engine.state.accounts, ['general']);

  engine.setDate(EMPTY_DAY);
  assert.deepStrictEqual(engine.state.accounts, ['general']);
});

test('기본 선택과 같은 계좌를 고르면 알리지 않지만 그 뒤로는 고른 계좌가 남는다', () => {
  const { engine, heard } = engineWithHeard();
  const state = engine.state;

  engine.setAccounts(state.accounts);
  assert.equal(engine.state, state);
  assert.deepStrictEqual(heard, []);

  engine.setDate(AFTER);
  assert.deepStrictEqual(engine.state.accounts, state.accounts);
});

test('조회일을 바꿔도 단면이 성립하면 단면이 남는다', () => {
  const { engine, heard } = engineWithHeard();
  engine.setView(metricOnSlice);
  heard.length = 0;

  engine.setDate(AFTER);

  assert.deepStrictEqual(engine.state.view, metricOnSlice);
  assert.deepStrictEqual(engine.cube.view, metricOnSlice);
  assert.equal(heard.length, 1);
});

test('조회일을 바꾸면 단면이 성립하지 않을 때 전체로 돌아가고 알림은 한 번이다', () => {
  const { engine, heard } = engineWithHeard();
  engine.setView({ mode: 'front', axis: 'metric', id: 'sell_transaction_tax' });
  heard.length = 0;

  engine.setDate(EMPTY_DAY);

  assert.deepStrictEqual(engine.state.view, { mode: 'full' });
  assert.deepStrictEqual(engine.cube.view, { mode: 'full' });
  assert.deepStrictEqual(heard.map((state) => [state.date, state.view]), [[EMPTY_DAY, { mode: 'full' }]]);
});
