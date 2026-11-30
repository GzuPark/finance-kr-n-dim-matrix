import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createEngine, createMatrix, QueryError } from '../src/index.ts';
import { readContractInput } from './support/datasets.ts';

const DATE = '2026-06-01';
const matrix = createMatrix(await readContractInput());
const ALL = matrix.taxonomy.accounts.map(({ id }) => id);

function engineWith(accounts: readonly string[] = ALL) {
  const engine = createEngine(matrix, { date: DATE });
  engine.setAccounts(accounts);
  return engine;
}

test('엔진은 캔버스 없이 만들어지고 처음 큐브는 규칙이 적용되는 계좌를 담는다', () => {
  const engine = createEngine(matrix, { date: DATE });
  assert.deepEqual(engine.state.accounts, engine.cube.accounts);
  assert.equal(engine.state.date, DATE);
  assert.equal(engine.state.autoRotate, false);
});

test('잘못된 날짜는 만들 때 QueryError 로 던진다', () => {
  assert.throws(() => createEngine(matrix, { date: 'tomorrow' }), QueryError);
});

test('계좌를 바꾸면 큐브와 상태가 새 계좌를 분류 순서로 담는다', () => {
  const engine = engineWith();
  engine.setAccounts([ALL[1]!, ALL[0]!, ALL[1]!]);
  assert.deepEqual(engine.state.accounts, [ALL[0], ALL[1]]);
  assert.deepEqual(engine.cube.accounts, [ALL[0], ALL[1]]);
});

test('계좌를 모두 빼면 빈 큐브가 된다', () => {
  const engine = engineWith();
  engine.setAccounts([]);
  assert.deepEqual(engine.state.accounts, []);
  assert.deepEqual(engine.cube.cells, []);
});

test('모르는 계좌는 QueryError 로 던지고 상태와 큐브를 그대로 둔다', () => {
  const engine = engineWith();
  const { state, cube } = engine;
  const heard: unknown[] = [];
  engine.subscribe((next) => heard.push(next));
  assert.throws(() => engine.setAccounts(['nope']), QueryError);
  assert.equal(engine.state, state);
  assert.equal(engine.cube, cube);
  assert.deepEqual(heard, []);
});

test('같은 계좌 집합을 다시 정하면 아무것도 바뀌지 않고 알리지 않는다', () => {
  const engine = engineWith();
  const { state, cube } = engine;
  const heard: unknown[] = [];
  engine.subscribe((next) => heard.push(next));
  engine.setAccounts([...ALL].reverse());
  assert.equal(engine.state, state);
  assert.equal(engine.cube, cube);
  assert.deepEqual(heard, []);
});

test('상태는 바뀔 때마다 새 값이고 이전 값은 그대로이다', () => {
  const engine = engineWith();
  const before = engine.state;
  engine.setAccounts([ALL[0]!]);
  assert.notEqual(engine.state, before);
  assert.deepEqual(before.accounts, ALL);
});

test('구독자는 바뀐 뒤의 새 상태를 받고 구독을 끊으면 더 받지 않는다', () => {
  const engine = engineWith();
  const heard: string[][] = [];
  const stop = engine.subscribe((next) => heard.push([...next.accounts]));
  engine.setAccounts([ALL[0]!]);
  stop();
  engine.setAccounts([ALL[1]!]);
  assert.deepEqual(heard, [[ALL[0]]]);
});

test('자동 회전을 켜고 끄면 상태가 바뀌고 알린다', () => {
  const engine = engineWith();
  const heard: boolean[] = [];
  engine.subscribe((next) => heard.push(next.autoRotate));
  engine.setAutoRotate(true);
  assert.equal(engine.state.autoRotate, true);
  engine.setAutoRotate(false);
  assert.deepEqual(heard, [true, false]);
});

test('자동 회전이 이미 그 값이면 알리지 않는다', () => {
  const engine = engineWith();
  const heard: unknown[] = [];
  engine.subscribe((next) => heard.push(next));
  engine.setAutoRotate(false);
  assert.deepEqual(heard, []);
});

function canvasWithoutWebGL(): { canvas: HTMLCanvasElement; asked: string[] } {
  const asked: string[] = [];
  const canvas = {
    getContext: (kind: string) => {
      asked.push(kind);
      return null;
    },
  } as unknown as HTMLCanvasElement;
  return { canvas, asked };
}

test('WebGL 을 얻지 못하면 붙이기는 실패를 값으로 돌려준다', () => {
  const { canvas, asked } = canvasWithoutWebGL();
  assert.deepEqual(engineWith().attach(canvas), { ok: false, reason: 'webgl_unavailable' });
  assert.deepEqual(asked, ['webgl2']);
});

test('모습을 골라서 붙여도 WebGL 을 얻지 못하면 실패를 값으로 돌려준다', () => {
  const { canvas } = canvasWithoutWebGL();
  assert.deepEqual(engineWith().attach(canvas, { theme: 'light', background: 'transparent' }), { ok: false, reason: 'webgl_unavailable' });
});

test('붙이기가 실패해도 엔진은 계좌와 자동 회전을 계속 바꾼다', () => {
  const engine = engineWith();
  engine.attach(canvasWithoutWebGL().canvas);
  engine.setAccounts([ALL[0]!]);
  engine.setAutoRotate(true);
  engine.resetCamera();
  assert.deepEqual(engine.cube.accounts, [ALL[0]]);
  assert.equal(engine.state.autoRotate, true);
});

test('붙이지 않은 엔진의 정리와 시점 초기화는 아무 일도 하지 않고 정리는 여러 번 해도 된다', () => {
  const engine = engineWith();
  engine.resetCamera();
  engine.dispose();
  engine.dispose();
  engine.setAccounts([ALL[0]!]);
  assert.deepEqual(engine.state.accounts, [ALL[0]]);
});
