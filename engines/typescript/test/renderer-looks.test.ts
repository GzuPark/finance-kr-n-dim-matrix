import assert from 'node:assert/strict';
import { test } from 'node:test';

import { changedLooks } from '../src/renderer/looks.ts';
import type { CubeCell, CubeModel } from '../src/view/index.ts';

const block = (metric: string, at: CubeCell['at'], more: Partial<CubeCell> = {}): CubeCell => ({ account: 'a', product: 'p', metric, at, dimmed: false, changed: false, shape: 'block', tone: 'value', ...more }) as CubeCell;
const modelOf = (cells: readonly CubeCell[], more: Partial<CubeModel> = {}): CubeModel => ({
  accounts: ['a'],
  cells,
  axes: [],
  view: { mode: 'full' },
  sliceable: { account: ['a'], product: ['p'], metric: ['x', 'y', 'z'] },
  headers: [],
  ...more,
});
const base = (): CubeCell[] => [block('x', [0, 0, 0]), block('y', [0, 0, 1]), block('z', [0, 0, 2])];

test('같은 모델이면 달라진 모습이 없다', () => {
  assert.deepEqual(changedLooks(modelOf(base()), modelOf(base())), { layout: 'same', cells: [], blocks: false });
});

test('색조가 다른 칸만 달라진 모습으로 꼽힌다', () => {
  const next = base();
  next[1] = block('y', [0, 0, 1], { tone: 'pending' });

  assert.deepEqual(changedLooks(modelOf(base()), modelOf(next)), { layout: 'same', cells: [1], blocks: true });
});

test('달라짐 표시가 바뀐 칸만 달라진 모습으로 꼽히고 블록은 그대로다', () => {
  const next = base();
  next[2] = block('z', [0, 0, 2], { changed: true });

  assert.deepEqual(changedLooks(modelOf(base()), modelOf(next)), { layout: 'same', cells: [2], blocks: false });
});

test('블록이 빈칸이 되면 그 칸만 달라진 모습이고 블록이 바뀐다', () => {
  const next: CubeCell[] = base();
  next[0] = { account: 'a', product: 'p', metric: 'x', at: [0, 0, 0], dimmed: false, changed: false, shape: 'empty' };

  assert.deepEqual(changedLooks(modelOf(base()), modelOf(next)), { layout: 'same', cells: [0], blocks: true });
});

test('글자가 다른 칸만 달라진 모습으로 꼽힌다', () => {
  const before = base().map((cell) => ({ ...cell, label: { text: '0.2%' } }));
  const after = before.map((cell, index) => (index === 0 ? { ...cell, label: { text: '0.15%' } } : cell));
  const sameMarks = before.map((cell, index) => (index === 1 ? { ...cell, label: { text: '0.2%', marks: [1] } } : cell));

  assert.deepEqual(changedLooks(modelOf(before), modelOf(after)), { layout: 'same', cells: [0], blocks: false });
  assert.deepEqual(changedLooks(modelOf(before), modelOf(sameMarks)), { layout: 'same', cells: [1], blocks: false });
});

test('칸이 옮겨졌으면 자리가 다르다', () => {
  const next = base();
  next[1] = block('y', [5, 0, 1]);

  assert.deepEqual(changedLooks(modelOf(base()), modelOf(next)), { layout: 'differs' });
});

test('칸의 수가 다르거나 칸이 바뀌었으면 자리가 다르다', () => {
  assert.deepEqual(changedLooks(modelOf(base()), modelOf(base().slice(1))), { layout: 'differs' });
  const swapped = base();
  swapped[0] = block('w', [0, 0, 0]);
  assert.deepEqual(changedLooks(modelOf(base()), modelOf(swapped)), { layout: 'differs' });
});

test('흐림이 다르거나 보기가 다르면 자리가 다르다', () => {
  const dimmed = base();
  dimmed[0] = block('x', [0, 0, 0], { dimmed: true });
  assert.deepEqual(changedLooks(modelOf(base()), modelOf(dimmed)), { layout: 'differs' });
  assert.deepEqual(changedLooks(modelOf(base()), modelOf(base(), { view: { mode: 'slice', axis: 'metric', id: 'x' } })), { layout: 'differs' });
});
