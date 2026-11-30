import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Box3, Color, Vector3 } from 'three';
import type { Object3D } from 'three';

import { cellKey, placedOf } from '../src/renderer/cells.ts';
import { THEME_COLORS, TONE_COLOR } from '../src/renderer/palette.ts';
import { createHighlight } from '../src/renderer/highlight.ts';
import { begin, frameAt } from '../src/renderer/motion.ts';
import { createSelection, onlySelectionDiffers } from '../src/renderer/selection.ts';
import type { CubeCell, CubeModel } from '../src/view/index.ts';

const cell = (at: CubeCell['at'], extra: Partial<CubeCell> = {}): CubeCell =>
  ({ account: 'a', product: 'p', metric: `m${at.join()}`, at, dimmed: false, selected: false, shape: 'block', tone: 'value', ...extra }) as CubeCell;
const empty = (at: CubeCell['at'], extra: Partial<CubeCell> = {}): CubeCell =>
  ({ account: 'a', product: 'p', metric: `m${at.join()}`, at, dimmed: false, selected: false, shape: 'empty', ...extra }) as CubeCell;
const model = (cells: readonly CubeCell[]): CubeModel => ({ accounts: ['a'], cells, axes: [], view: { mode: 'full' }, sliceable: { account: [], product: [], metric: [] }, headers: [] });

const channels = (color: string | number): number[] => {
  const hex = new Color(color).getHex();
  return [hex >> 16, (hex >> 8) & 255, hex & 255].map((value) => value & 255);
};
const distance = (a: string | number, b: string | number): number => Math.hypot(...channels(a).map((value, i) => value - channels(b)[i]!));

for (const theme of ['dark', 'light'] as const) {
  test(`${theme}: 선택의 색은 가리킴의 윤곽선과 모든 색조에서 뚜렷이 다르다`, () => {
    const { selected, label } = THEME_COLORS[theme];

    assert.ok(distance(selected, label) >= 100);
    for (const tone of Object.values(TONE_COLOR)) assert.ok(distance(selected, tone) >= 100, `${selected} 와 ${tone.toString(16)}`);
  });
}

test('선택이 없으면 윤곽선은 숨어 있다', () => {
  const { outline, select, follow } = createSelection('#ff0000');

  select(undefined);
  follow(new Map());

  assert.equal(outline.visible, false);
});

test('선택한 칸의 자리에 윤곽선이 놓인다', () => {
  const picked = cell([1, 2, 3], { selected: true });
  const { outline, select, follow } = createSelection('#ff0000');

  select(picked);
  follow(placedOf([picked], 'full'));

  assert.equal(outline.visible, true);
  assert.deepEqual(outline.position.toArray(), [1, 2, 3]);
});

test('움직이는 동안 윤곽선은 칸을 따라간다', () => {
  const picked = cell([1, 2, 3], { selected: true });
  const { outline, select, follow } = createSelection('#ff0000');
  select(picked);

  follow(new Map([[cellKey(picked), { at: [0.5, 1, 1.5], fade: 0 }]]));

  assert.deepEqual(outline.position.toArray(), [0.5, 1, 1.5]);
});

test('블록이 없는 빈 칸에도 윤곽선이 놓이고 움직임을 따른다', () => {
  const picked = empty([4, 0, 0], { selected: true });
  const { outline, select, follow } = createSelection('#ff0000');
  select(picked);

  follow(placedOf([cell([0, 0, 0]), picked], 'full'));

  assert.equal(outline.visible, true);
  assert.deepEqual(outline.position.toArray(), [4, 0, 0]);
  assert.deepEqual(placedOf([picked], 'full').get(cellKey(picked))?.at, [4, 0, 0]);
});

test('움직이는 중에 고른 빈 칸의 윤곽선도 움직임을 따라간다', () => {
  const pose = { target: [0, 0, 0], direction: [0, 0, 1], distance: 10, up: [0, 1, 0] } as const;
  const movement = begin({ cells: placedOf([empty([0, 0, 0], { metric: 'm' })], 'full'), pose }, { cells: placedOf([empty([4, 0, 0], { metric: 'm' })], 'slice'), pose }, 0, 100);
  const { outline, select, follow } = createSelection('#ff0000');

  select(empty([4, 0, 0], { metric: 'm', selected: true }));
  follow(frameAt(movement, 50).cells);

  assert.deepEqual(outline.position.toArray(), [2, 0, 0]);
});

test('칸의 자리를 모를 때는 선택한 칸의 자리에 놓인다', () => {
  const picked = empty([4, 0, 0], { selected: true });
  const { outline, select, follow } = createSelection('#ff0000');
  select(picked);

  follow(new Map());

  assert.deepEqual(outline.position.toArray(), [4, 0, 0]);
});

test('선택을 지우면 윤곽선이 숨는다', () => {
  const picked = cell([1, 2, 3], { selected: true });
  const { outline, select, follow } = createSelection('#ff0000');
  select(picked);
  follow(placedOf([picked], 'full'));

  select(undefined);
  follow(placedOf([picked], 'full'));

  assert.equal(outline.visible, false);
});

test('선택 말고는 같은 모델이면 그것만 다르다고 한다', () => {
  const before = model([cell([0, 0, 0]), cell([1, 0, 0])]);
  const after = model([cell([0, 0, 0], { selected: true }), cell([1, 0, 0])]);

  assert.equal(onlySelectionDiffers(before, after), true);
  assert.equal(onlySelectionDiffers(after, before), true);
  assert.equal(onlySelectionDiffers(before, before), true);
});

test('칸의 자리나 보기가 다르면 선택만 다른 것이 아니다', () => {
  const before = model([cell([0, 0, 0])]);

  assert.equal(onlySelectionDiffers(before, model([cell([0, 1, 0], { selected: true })])), false);
  assert.equal(onlySelectionDiffers(before, { ...before, view: { mode: 'slice', axis: 'account', id: 'a' } }), false);
  assert.equal(onlySelectionDiffers(before, model([cell([0, 0, 0]), cell([1, 0, 0])])), false);
});

const edgeOf = (lines: Object3D): number => new Box3().setFromObject(lines).getSize(new Vector3()).x;

test('선택의 상자는 어느 것도 가리킴의 윤곽선과 크기가 같지 않아 같은 블록에서도 둘이 겹치지 않는다', () => {
  const hover = edgeOf(createHighlight('#ffffff').outline);
  const boxes = createSelection('#ff0000').outline.children.map(edgeOf);

  assert.ok(boxes.length > 0);
  for (const box of boxes) assert.ok(Math.abs(box - hover) > 0.005, `${box} 와 ${hover}`);
});
