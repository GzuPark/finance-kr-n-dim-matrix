import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Color, InstancedMesh, Matrix4, Vector3 } from 'three';

import { blockCells, buildCells, cellExtent } from '../src/renderer/cells.ts';
import { TONE_COLOR } from '../src/renderer/palette.ts';
import type { CubeCell } from '../src/view/index.ts';

const block = (at: CubeCell['at'], tone: 'value' | 'exempt'): CubeCell => ({ account: 'a', product: 'p', metric: 'm', at, dimmed: false, shape: 'block', tone });
const empty = (at: CubeCell['at']): CubeCell => ({ account: 'a', product: 'p', metric: 'm', at, dimmed: false, shape: 'empty' });

function parts(cells: readonly CubeCell[]) {
  const group = buildCells(cells);
  return { group, blocks: group.children.find((child): child is InstancedMesh => child instanceof InstancedMesh) };
}

test('블록 칸마다 인스턴스가 하나이고 빈칸은 인스턴스가 되지 않는다', () => {
  const { blocks } = parts([block([0, 0, 0], 'value'), block([1, 0, 0], 'exempt'), empty([2, 0, 0])]);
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

test('빈칸만 있으면 그릴 것이 하나도 없다', () => {
  assert.equal(parts([empty([0, 0, 0]), empty([1, 0, 0])]).group.children.length, 0);
});

test('빈칸을 더해도 그릴 물체의 수는 같다', () => {
  const filled = parts([block([0, 0, 0], 'value')]).group.children.length;
  assert.equal(parts([block([0, 0, 0], 'value'), empty([1, 0, 0])]).group.children.length, filled);
});

test('범위는 빈칸도 덮는다', () => {
  const points = cellExtent([block([0, 0, 0], 'value'), empty([5, 0, 0])]);
  assert.ok(points.some(([x]) => x > 5));
});

test('블록 칸은 인스턴스의 순서대로 나오고 빈칸은 빠진다', () => {
  const cells = [block([0, 0, 0], 'value'), empty([1, 0, 0]), block([2, 0, 0], 'exempt')];

  assert.deepEqual(blockCells(cells).map(({ at }) => at), [[0, 0, 0], [2, 0, 0]]);
});
