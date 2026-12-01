import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createEngine, createMatrix, QueryError } from '../src/index.ts';
import type { CellRef, CubeCell, CubeView, EngineState } from '../src/index.ts';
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
const refOf = ({ account, product, metric }: CubeCell): CellRef => ({ account, ...(product !== undefined && { product }), metric });
const [A, B] = [...new Set(probe.cube.cells.map((cell) => cell.account))] as [string, string];
const inA = refOf(probe.cube.cells.find((cell) => cell.account === A && cell.product !== undefined)!);
const inB = refOf(probe.cube.cells.find((cell) => cell.account === B && cell.product !== undefined)!);
const accountSlice = (id: string): CubeView => ({ mode: 'slice', axis: 'account', id });
const selected = (cube: { readonly cells: readonly CubeCell[] }) => cube.cells.filter((cell) => cell.selected).map(refOf);

test('고르기 전에는 선택이 없고 어느 칸도 선택되지 않았다', () => {
  const engine = createEngine(matrix, { date: DATE });

  assert.equal('selection' in engine.state, false);
  assert.deepStrictEqual(selected(engine.cube), []);
});

test('칸을 고르면 상태와 큐브에 하나만 담기고 한 번 알린다', () => {
  const { engine, heard } = engineWithHeard();

  engine.select(inA);

  assert.deepStrictEqual(engine.state.selection, inA);
  assert.deepStrictEqual(selected(engine.cube), [inA]);
  assert.deepStrictEqual(heard.map((state) => state.selection), [inA]);
  assert.equal(heard[0], engine.state);
});

test('다른 칸을 고르면 선택이 옮겨 간다', () => {
  const { engine, heard } = engineWithHeard();

  engine.select(inA);
  engine.select(inB);

  assert.deepStrictEqual(selected(engine.cube), [inB]);
  assert.equal(heard.length, 2);
});

test('같은 칸을 거듭 고르면 알리지 않는다', () => {
  const { engine, heard } = engineWithHeard();

  engine.select(inA);
  engine.select({ ...inA });

  assert.equal(heard.length, 1);
});

test('선택을 지우면 상태에서 빠지고 한 번 알린다', () => {
  const { engine, heard } = engineWithHeard();
  engine.select(inA);

  engine.select(undefined);

  assert.equal('selection' in engine.state, false);
  assert.deepStrictEqual(selected(engine.cube), []);
  assert.equal(heard.length, 2);
  assert.equal('selection' in heard[1]!, false);
});

test('고른 것이 없을 때 지워도 알리지 않는다', () => {
  const { engine, heard } = engineWithHeard();

  engine.select(undefined);

  assert.deepStrictEqual(heard, []);
});

test('모델에 없는 칸을 고르면 QueryError 이고 아무것도 바뀌지 않는다', () => {
  const { engine, heard } = engineWithHeard();
  engine.select(inA);
  const before = engine.state;

  assert.throws(
    () => engine.select({ account: 'nope', metric: 'nothing' }),
    (error: unknown) => {
      assert.ok(error instanceof QueryError);
      const [problem] = error.problems;
      assert.equal(error.problems.length, 1);
      assert.ok(problem?.code === 'not_selectable');
      assert.deepStrictEqual([problem.account, problem.product, problem.metric], ['nope', undefined, 'nothing']);
      assert.equal('product' in problem, false);
      return true;
    },
  );

  assert.equal(engine.state, before);
  assert.deepStrictEqual(selected(engine.cube), [inA]);
  assert.equal(heard.length, 1);
});

test('모양이 틀린 칸은 key 가 cell 이고 expected 가 CellRef 인 invalid_argument 이다', () => {
  const { engine } = engineWithHeard();

  for (const given of ['general', { account: 'general' }, { account: 'general', product: 1, metric: 'm' }]) {
    assert.throws(
      () => engine.select(given as unknown as CellRef),
      (error: unknown) => {
        assert.ok(error instanceof QueryError);
        assert.deepStrictEqual(
          error.problems.map(({ message, ...fields }) => fields),
          [{ code: 'invalid_argument', key: 'cell', expected: 'CellRef' }],
        );
        return true;
      },
    );
  }
});

test('null 을 고르면 선택을 지운다', () => {
  const { engine, heard } = engineWithHeard();
  engine.select(inA);

  engine.select(null);

  assert.equal('selection' in engine.state, false);
  assert.equal(heard.length, 2);
});

test('흐려진 칸을 고르면 QueryError 이다', () => {
  const { engine } = engineWithHeard();
  engine.setView(accountSlice(A));

  assert.throws(() => engine.select(inB), QueryError);
  assert.equal('selection' in engine.state, false);
});

test('고른 칸을 품은 단면으로 보기를 바꾸면 선택이 남는다', () => {
  const { engine, heard } = engineWithHeard();
  engine.select(inA);

  engine.setView(accountSlice(A));

  assert.deepStrictEqual(engine.state.selection, inA);
  assert.deepStrictEqual(selected(engine.cube), [inA]);
  assert.equal(heard.length, 2);
});

test('되돌려 전체로 나와도 선택이 남는다', () => {
  const { engine } = engineWithHeard();
  engine.setView(accountSlice(A));
  engine.select(inA);

  engine.back();

  assert.deepStrictEqual(engine.state.selection, inA);
  assert.deepStrictEqual(selected(engine.cube), [inA]);
});

test('고른 칸을 뺀 단면으로 바꾸면 같은 알림 하나로 선택이 지워진다', () => {
  const { engine, heard } = engineWithHeard();
  engine.select(inA);

  engine.setView(accountSlice(B));

  assert.equal('selection' in engine.state, false);
  assert.deepStrictEqual(selected(engine.cube), []);
  assert.equal(heard.length, 2);
  assert.deepStrictEqual({ view: heard[1]!.view, selection: 'selection' in heard[1]! }, { view: accountSlice(B), selection: false });
});

test('고른 칸의 계좌를 빼면 같은 알림 하나로 선택이 지워진다', () => {
  const { engine, heard } = engineWithHeard();
  engine.select(inA);

  engine.setAccounts(engine.state.accounts.filter((account) => account !== A));

  assert.equal('selection' in engine.state, false);
  assert.deepStrictEqual(selected(engine.cube), []);
  assert.equal(heard.length, 2);
  assert.equal('selection' in heard[1]!, false);
});

test('다른 계좌를 빼도 선택은 남는다', () => {
  const { engine } = engineWithHeard();
  engine.select(inA);

  engine.setAccounts(engine.state.accounts.filter((account) => account !== B));

  assert.deepStrictEqual(engine.state.selection, inA);
});
