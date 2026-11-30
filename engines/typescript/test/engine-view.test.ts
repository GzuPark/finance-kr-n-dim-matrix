import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createEngine, createMatrix, createView, QueryError } from '../src/index.ts';
import type { CubeView, EngineState } from '../src/index.ts';
import { readContractInput } from './support/datasets.ts';

const DATE = '2026-06-01';
const matrix = createMatrix(await readContractInput());

function engineWithHeard() {
  const engine = createEngine(matrix, { date: DATE });
  const heard: EngineState[] = [];
  engine.subscribe((state) => heard.push(state));
  return { engine, heard };
}

const probe = createEngine(matrix, { date: DATE });
const inCube = probe.cube.cells.find((cell) => cell.product !== undefined)!;
const [A, B] = [...new Set(probe.cube.cells.map((cell) => cell.account))] as [string, string];
const [M, N] = [...new Set(probe.cube.cells.filter((cell) => cell.product !== undefined).map((cell) => cell.metric))] as [string, string];
const PRODUCT = inCube.product!;

const slice = (axis: 'account' | 'product' | 'metric', id: string): CubeView => ({ mode: 'slice', axis, id });
const front = (axis: 'account' | 'product' | 'metric', id: string): CubeView => ({ mode: 'front', axis, id });

test('처음 보기는 전체이다', () => {
  const engine = createEngine(matrix, { date: DATE });

  assert.deepStrictEqual(engine.state.view, { mode: 'full' });
  assert.deepStrictEqual(engine.cube.view, { mode: 'full' });
});

test('보기를 정하면 큐브와 상태가 바뀌고 한 번 알린다', () => {
  const { engine, heard } = engineWithHeard();

  engine.setView(slice('account', A));

  assert.deepStrictEqual(engine.state.view, slice('account', A));
  assert.deepStrictEqual(engine.cube.view, slice('account', A));
  assert.ok(engine.cube.cells.some((cell) => cell.dimmed) && engine.cube.cells.some((cell) => !cell.dimmed));
  assert.deepStrictEqual(heard.map((state) => state.view), [slice('account', A)]);
  assert.equal(heard[0], engine.state);
});

test('보기를 바꿔도 날짜와 계좌와 자동 회전은 그대로이다', () => {
  const { engine } = engineWithHeard();
  const before = engine.state;

  engine.setView(front('metric', M));

  assert.deepStrictEqual({ ...engine.state, view: before.view }, before);
});

test('전체에서 단면, 정면으로 들어가고 되돌리면 단면, 전체의 차례로 나온다', () => {
  const { engine, heard } = engineWithHeard();

  engine.setView(slice('metric', M));
  engine.setView(front('metric', M));
  engine.back();
  engine.back();

  assert.deepStrictEqual(heard.map((state) => state.view), [slice('metric', M), front('metric', M), slice('metric', M), { mode: 'full' }]);
  assert.deepStrictEqual(engine.cube, createEngine(matrix, { date: DATE }).cube);
});

test('전체에서 되돌리면 아무 일도 없고 알리지 않는다', () => {
  const { engine, heard } = engineWithHeard();
  const { state, cube } = engine;

  engine.back();

  assert.equal(engine.state, state);
  assert.equal(engine.cube, cube);
  assert.deepStrictEqual(heard, []);
});

test('단면에서 다른 단면으로, 정면에서 다른 정면으로 바로 옮긴다', () => {
  const { engine, heard } = engineWithHeard();

  engine.setView(slice('account', A));
  engine.setView(slice('account', B));
  engine.setView(front('product', PRODUCT));
  engine.setView(front('metric', N));

  assert.deepStrictEqual(heard.map((state) => state.view), [slice('account', A), slice('account', B), front('product', PRODUCT), front('metric', N)]);
});

test('같은 보기를 다시 정하면 알리지 않고 큐브도 그대로이다', () => {
  const { engine, heard } = engineWithHeard();
  engine.setView(front('account', A));
  const { state, cube } = engine;

  engine.setView({ ...front('account', A) });

  assert.equal(engine.state, state);
  assert.equal(engine.cube, cube);
  assert.equal(heard.length, 1);
});

test('전체를 다시 정해도 알리지 않는다', () => {
  const { engine, heard } = engineWithHeard();

  engine.setView({ mode: 'full' });

  assert.deepStrictEqual(heard, []);
});

test('큐브에 없거나 모양이 틀린 보기는 QueryError 로 던지고 아무것도 바꾸지 않는다', () => {
  const { engine, heard } = engineWithHeard();
  engine.setView(slice('account', A));
  const { state, cube } = engine;

  for (const bad of [slice('account', 'nope'), slice('metric', 'nope'), { mode: 'front' }, null] as unknown as CubeView[]) {
    assert.throws(() => engine.setView(bad), QueryError);
  }

  assert.equal(engine.state, state);
  assert.equal(engine.cube, cube);
  assert.equal(heard.length, 1);
});

test('엔진의 단면은 전체에서는 없고 단면과 정면에서는 지금 날짜와 계좌의 값이다', () => {
  const engine = createEngine(matrix, { date: DATE });
  const view = createView(matrix);
  assert.equal(engine.slice(), undefined);

  engine.setView(slice('metric', M));
  assert.deepStrictEqual(engine.slice(), view.slice({ date: DATE, accounts: engine.state.accounts, axis: 'metric', id: M }));

  engine.setView(front('account', A));
  assert.deepStrictEqual(engine.slice(), view.slice({ date: DATE, accounts: engine.state.accounts, axis: 'account', id: A }));
});

test('엔진의 단면은 상황을 받는다', () => {
  const engine = createEngine(matrix, { date: DATE });
  engine.setView(slice('account', A));

  assert.deepStrictEqual(
    engine.slice({ situation: 'pension_over_threshold_separate' }),
    createView(matrix).slice({ date: DATE, accounts: engine.state.accounts, axis: 'account', id: A, situation: 'pension_over_threshold_separate' }),
  );
  assert.throws(() => engine.slice({ situation: 'nope' as never }), QueryError);
});

test('붙이지 않은 엔진도 보기를 바꾼다', () => {
  const engine = createEngine(matrix, { date: DATE });
  engine.attach({ getContext: () => null } as unknown as HTMLCanvasElement);

  engine.setView(front('product', PRODUCT));

  assert.deepStrictEqual(engine.state.view, front('product', PRODUCT));
});

const reading = createView(matrix);
const metricsOf = (accounts: readonly string[]) => new Set(reading.cube({ date: DATE, accounts }).cells.map((cell) => cell.metric));
const DEFAULT_ACCOUNTS = probe.state.accounts;
const LOST = DEFAULT_ACCOUNTS.flatMap((only) => [...metricsOf(DEFAULT_ACCOUNTS)].filter((metric) => !metricsOf([only]).has(metric)).map((metric) => ({ only, metric })))[0]!;

test('시험 데이터에는 계좌를 줄이면 규칙이 없어 빠지는 항목이 있다', () => {
  assert.ok(LOST !== undefined);
});

test('넣을 계좌가 바뀌어도 단면의 계좌가 남아 있으면 보기를 그대로 두고 한 번만 알린다', () => {
  const { engine, heard } = engineWithHeard();
  engine.setView(front('account', A));
  heard.length = 0;

  engine.setAccounts([A]);

  assert.deepStrictEqual(engine.state.view, front('account', A));
  assert.deepStrictEqual(engine.cube.view, front('account', A));
  assert.deepStrictEqual(heard.map((state) => [state.accounts, state.view]), [[[A], front('account', A)]]);
});

test('단면의 계좌를 빼면 보기가 전체로 돌아가고 한 번만 알린다', () => {
  const { engine, heard } = engineWithHeard();
  engine.setView(slice('account', A));
  heard.length = 0;

  engine.setAccounts([B]);

  assert.deepStrictEqual(engine.state.view, { mode: 'full' });
  assert.deepStrictEqual(engine.cube.view, { mode: 'full' });
  assert.deepStrictEqual(engine.cube.accounts, [B]);
  assert.ok(engine.cube.cells.every((cell) => !cell.dimmed));
  assert.deepStrictEqual(heard.map((state) => [state.accounts, state.view]), [[[B], { mode: 'full' }]]);
});

test('정면의 항목이 규칙이 없어 빠지면 단면이 아니라 전체로 돌아간다', () => {
  const { engine, heard } = engineWithHeard();
  engine.setView(front('metric', LOST.metric));
  heard.length = 0;

  engine.setAccounts([LOST.only]);

  assert.deepStrictEqual(engine.state.view, { mode: 'full' });
  assert.equal(heard.length, 1);
});

test('계좌를 모두 빼면 상품의 단면도 전체로 돌아간다', () => {
  const engine = createEngine(matrix, { date: DATE });
  engine.setView(slice('product', PRODUCT));

  engine.setAccounts([]);

  assert.deepStrictEqual(engine.state.view, { mode: 'full' });
  assert.deepStrictEqual(engine.cube.cells, []);
});

test('계좌를 다시 넣어도 돌아간 보기는 전체로 남는다', () => {
  const engine = createEngine(matrix, { date: DATE });
  engine.setView(slice('account', A));
  engine.setAccounts([B]);

  engine.setAccounts([A, B]);

  assert.deepStrictEqual(engine.state.view, { mode: 'full' });
});

test('모르는 계좌는 던지고 보기도 그대로이다', () => {
  const { engine, heard } = engineWithHeard();
  engine.setView(slice('account', A));
  const { state, cube } = engine;

  assert.throws(() => engine.setAccounts(['nope']), QueryError);

  assert.equal(engine.state, state);
  assert.equal(engine.cube, cube);
  assert.equal(heard.length, 1);
});

test('같은 계좌를 다시 정하면 보기가 있어도 알리지 않는다', () => {
  const { engine, heard } = engineWithHeard();
  engine.setView(slice('account', A));

  engine.setAccounts([...engine.state.accounts].reverse());

  assert.equal(heard.length, 1);
});

test('넣은 계좌가 바뀌면 단면의 값도 새 계좌로 읽는다', () => {
  const engine = createEngine(matrix, { date: DATE });
  const kept = reading.cube({ date: DATE, accounts: [A] }).cells.find((cell) => cell.product !== undefined)!.metric;
  engine.setView(slice('metric', kept));
  engine.setAccounts([A]);

  assert.deepStrictEqual(engine.slice()?.combination?.columns.map((column) => column.id), [A]);
});

test('정면의 회전 잠금은 처음에 켜져 있다', () => {
  assert.equal(createEngine(matrix, { date: DATE }).state.frontLocked, true);
});

test('회전 잠금을 바꾸면 상태가 바뀌고 한 번 알린다', () => {
  const { engine, heard } = engineWithHeard();

  engine.setFrontLocked(false);

  assert.equal(engine.state.frontLocked, false);
  assert.deepStrictEqual(heard.map((state) => state.frontLocked), [false]);
  assert.equal(heard[0], engine.state);
});

test('같은 회전 잠금을 다시 정하면 알리지 않는다', () => {
  const { engine, heard } = engineWithHeard();

  engine.setFrontLocked(true);
  engine.setFrontLocked(false);
  engine.setFrontLocked(false);

  assert.equal(heard.length, 1);
});

test('회전 잠금은 보기를 바꾸고 되돌려도 그대로이다', () => {
  const { engine } = engineWithHeard();
  engine.setFrontLocked(false);

  engine.setView(front('metric', M));
  engine.back();
  engine.back();
  assert.equal(engine.state.frontLocked, false);

  engine.setFrontLocked(true);
  engine.setView(front('account', A));
  engine.back();
  assert.equal(engine.state.frontLocked, true);
});
