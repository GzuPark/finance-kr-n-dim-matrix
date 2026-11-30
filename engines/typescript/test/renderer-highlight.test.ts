import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Color, InstancedMesh } from 'three';

import { createBlocks, placedOf } from '../src/renderer/cells.ts';
import { createHighlight, hoverNotice } from '../src/renderer/highlight.ts';
import { TONE_COLOR } from '../src/renderer/palette.ts';
import type { CubeCell } from '../src/view/index.ts';

const cell = (at: CubeCell['at']): CubeCell => ({ account: 'a', product: 'p', metric: `m${at.join()}`, at, dimmed: false, selected: false, shape: 'block', tone: 'value' });
const meshOf = (cells: readonly CubeCell[]): InstancedMesh => {
  const blocks = createBlocks(cells);
  blocks.place(placedOf(cells, 'slice'));
  return blocks.solid;
};
const colorOf = (mesh: InstancedMesh, index: number) => mesh.getColorAt(index, new Color()) ?? new Color();

test('가리킨 블록은 밝아지고 윤곽선이 그 블록의 자리에 놓인다', () => {
  const mesh = meshOf([cell([0, 0, 0]), cell([3, -1, 2])]);
  const { outline, light } = createHighlight('#ffffff');

  light(mesh, 1);

  assert.equal(outline.visible, true);
  assert.deepEqual(outline.position.toArray(), [3, -1, 2]);
  const lit = new Color();
  mesh.getColorAt(1, lit);
  assert.ok(lit.getHSL({ h: 0, s: 0, l: 0 }).l > new Color(TONE_COLOR.value).getHSL({ h: 0, s: 0, l: 0 }).l);
});

test('다른 블록을 가리키면 앞의 블록은 원래 색으로 돌아온다', () => {
  const mesh = meshOf([cell([0, 0, 0]), cell([1, 0, 0])]);
  const { light } = createHighlight('#ffffff');

  light(mesh, 0);
  light(mesh, 1);

  assert.equal(colorOf(mesh, 0).getHex(), TONE_COLOR.value);
});

test('가리키기를 그치면 블록은 원래 색이고 윤곽선은 숨는다', () => {
  const mesh = meshOf([cell([0, 0, 0])]);
  const { outline, light } = createHighlight('#ffffff');

  light(mesh, 0);
  light(undefined, undefined);

  assert.equal(colorOf(mesh, 0).getHex(), TONE_COLOR.value);
  assert.equal(outline.visible, false);
});

test('같은 블록을 거듭 가리켜도 그치면 원래 색으로 돌아온다', () => {
  const mesh = meshOf([cell([0, 0, 0])]);
  const { light } = createHighlight('#ffffff');

  light(mesh, 0);
  light(mesh, 0);
  light(undefined, undefined);

  assert.equal(colorOf(mesh, 0).getHex(), TONE_COLOR.value);
});

test('포인터가 움직이면 같은 블록 위여도 알린다', () => {
  assert.equal(hoverNotice(1, 1, true), 'hit');
});

test('포인터는 그대로이고 시점만 바뀌어 같은 블록이면 알리지 않는다', () => {
  assert.equal(hoverNotice(1, 1, false), 'silent');
});

test('시점이 바뀌어 포인터 밑에 다른 블록이 오면 알린다', () => {
  assert.equal(hoverNotice(1, 2, false), 'hit');
});

test('블록을 떠나면 가리킨 칸이 없다고 알린다', () => {
  assert.equal(hoverNotice(1, undefined, true), 'none');
  assert.equal(hoverNotice(1, undefined, false), 'none');
});

test('블록 밖에서 움직이면 알리지 않는다', () => {
  assert.equal(hoverNotice(undefined, undefined, true), 'silent');
});
