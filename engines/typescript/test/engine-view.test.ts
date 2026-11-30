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
