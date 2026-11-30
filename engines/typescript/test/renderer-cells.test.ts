import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Color, InstancedMesh, LineSegments, Matrix4, Vector3 } from 'three';

import { buildCells } from '../src/renderer/cells.ts';
import { TONE_COLOR } from '../src/renderer/palette.ts';
import type { CubeCell } from '../src/view/index.ts';

const block = (at: CubeCell['at'], tone: 'value' | 'exempt'): CubeCell => ({ account: 'a', product: 'p', metric: 'm', at, shape: 'block', tone });
const frame = (at: CubeCell['at']): CubeCell => ({ account: 'a', product: 'p', metric: 'm', at, shape: 'empty' });

function parts(cells: readonly CubeCell[]) {
  const group = buildCells(cells);
  return {
    group,
    blocks: group.children.find((child): child is InstancedMesh => child instanceof InstancedMesh),
    frames: group.children.find((child): child is LineSegments => child instanceof LineSegments),
  };
}

test('블록 칸마다 인스턴스가 하나이고 틀 칸은 인스턴스가 되지 않는다', () => {
  const { blocks } = parts([block([0, 0, 0], 'value'), block([1, 0, 0], 'exempt'), frame([2, 0, 0])]);
  assert.equal(blocks?.count, 2);
});

test('블록은 칸의 자리에 놓인다', () => {
  const { blocks } = parts([block([1, -2, 3], 'value')]);
  const matrix = new Matrix4();
  blocks?.getMatrixAt(0, matrix);
  assert.deepEqual(new Vector3().setFromMatrixPosition(matrix).toArray(), [1, -2, 3]);
});

test('블록의 색은 칸의 상태의 색이다', () => {
  const { blocks } = parts([block([0, 0, 0], 'value'), block([1, 0, 0], 'exempt')]);
  const color = new Color();
  blocks?.getColorAt(1, color);
  assert.equal(color.getHex(), TONE_COLOR.exempt);
});

test('틀 칸마다 모서리 열두 줄이 생긴다', () => {
  const { frames } = parts([frame([0, 0, 0]), frame([1, 0, 0])]);
  assert.equal(frames?.geometry.getAttribute('position').count, 2 * 12 * 2);
});

test('블록만 있으면 틀 선은 만들지 않고 틀만 있으면 블록을 만들지 않는다', () => {
  assert.equal(parts([block([0, 0, 0], 'value')]).frames, undefined);
  assert.equal(parts([frame([0, 0, 0])]).blocks, undefined);
});
