import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createEngine, createMatrix } from '../src/index.ts';
import type { CubeView, EngineState } from '../src/index.ts';
import { readContractInput } from './support/datasets.ts';

const BEFORE = '2025-12-31';
const AFTER = '2026-01-01';
const matrix = createMatrix(await readContractInput());

function engineWithHeard(date = BEFORE) {
  const engine = createEngine(matrix, { date });
  const heard: EngineState[] = [];
  engine.subscribe((state) => heard.push(state));
  return { engine, heard };
}

test('처음에는 정부안을 포함하지 않는다', () => {
  const { engine } = engineWithHeard();

  assert.equal(engine.state.includePending, false);
});

test('정부안 포함을 바꾸면 큐브를 다시 계산하고 한 번 알린다', () => {
  const { engine, heard } = engineWithHeard(AFTER);
  const tones = () => engine.cube.cells.filter((cell) => cell.shape === 'block' && cell.tone === 'pending').length;
  assert.equal(tones(), 0);

  engine.setIncludePending(true);
  assert.equal(engine.state.includePending, true);
  assert.ok(tones() > 0);
  assert.equal(heard.length, 1);

  engine.setIncludePending(true);
  assert.equal(heard.length, 1);

  engine.setIncludePending(false);
  assert.equal(engine.state.includePending, false);
  assert.equal(tones(), 0);
  assert.equal(heard.length, 2);
});

test('정부안 포함은 달라진 칸의 목록과 단면의 값에도 쓰인다', () => {
  const { engine } = engineWithHeard('2027-01-01');
  engine.setAccounts(['sample_account_c']);
  engine.setCompareDate('2026-06-01');
  const before = engine.changes().map(({ product }) => product);

  engine.setIncludePending(true);

  assert.ok(!before.includes('us_stock'));
  assert.ok(engine.changes().some(({ product }) => product === 'us_stock'));
});

test('정부안 포함은 단면의 값에도 쓰인다', () => {
  const { engine } = engineWithHeard('2026-01-01');
  engine.setAccounts(['sample_account_e']);
  engine.setView({ mode: 'slice', axis: 'account', id: 'sample_account_e' });
  const pendingCells = () => engine.slice()?.combination?.cells.flat().filter((cell) => 'pending' in cell && cell.pending).length;
  assert.equal(pendingCells(), 0);

  engine.setIncludePending(true);

  assert.ok((pendingCells() ?? 0) > 0);
});

test('정부안 포함을 바꿔도 단면이 성립하면 남고 정부안만 있는 항목의 단면은 정부안을 빼면 전체로 돌아가며 알림은 한 번이다', () => {
  const { engine, heard } = engineWithHeard('2027-01-01');
  engine.setAccounts(['sample_account_e']);
  engine.setIncludePending(true);
  const pendingOnly: CubeView = { mode: 'slice', axis: 'metric', id: 'sample_limit' };
  engine.setView(pendingOnly);
  engine.setView({ mode: 'slice', axis: 'product', id: 'sample_p_pend_a' });
  engine.setIncludePending(false);
  assert.equal(engine.state.view.mode, 'slice');
  engine.setIncludePending(true);
  engine.setView(pendingOnly);
  heard.length = 0;

  engine.setIncludePending(false);

  assert.deepStrictEqual(engine.state.view, { mode: 'full' });
  assert.equal(heard.length, 1);
});

test('계약 데이터의 큐브를 그대로 상태가 가진다', () => {
  const { engine } = engineWithHeard(AFTER);
  engine.setCompareDate(BEFORE);
  engine.setIncludePending(true);

  assert.deepStrictEqual(engine.state, { date: AFTER, compareDate: BEFORE, includePending: true, accounts: engine.cube.accounts, autoRotate: false, frontLocked: true, view: { mode: 'full' } });
});
