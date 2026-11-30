import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Color, InstancedBufferAttribute, Matrix4, Vector3 } from 'three';

import { blockCells, cellExtent, createBlocks, FAINT_OPACITY, placedOf } from '../src/renderer/cells.ts';
import { TONE_COLOR } from '../src/renderer/palette.ts';
import type { CubeCell } from '../src/view/index.ts';

const block = (at: CubeCell['at'], tone: 'value' | 'exempt', dimmed = false, metric = `m${at.join()}`): CubeCell => ({ account: 'a', product: 'p', metric, at, dimmed, changed: false, shape: 'block', tone });
const empty = (at: CubeCell['at']): CubeCell => ({ account: 'a', product: 'p', metric: `m${at.join()}`, at, dimmed: false, changed: false, shape: 'empty' });

function drawn(cells: readonly CubeCell[]) {
  const blocks = createBlocks(cells);
  const solidCells = blocks.place(placedOf(cells, 'slice'));
  return { blocks, solidCells };
}

const alphaOf = (mesh: { geometry: { getAttribute(name: string): unknown } }, index: number): number => (mesh.geometry.getAttribute('instanceAlpha') as InstancedBufferAttribute).getX(index);

test('흐리지 않은 블록마다 단단한 인스턴스가 하나이고 빈칸은 인스턴스가 되지 않는다', () => {
  const { blocks } = drawn([block([0, 0, 0], 'value'), block([1, 0, 0], 'exempt'), empty([2, 0, 0])]);
  assert.equal(blocks.solid.count, 2);
  assert.equal(blocks.faint.count, 0);
});

test('흐린 블록은 단단한 블록과 다른 물체에 옅게 그려진다', () => {
  const { blocks } = drawn([block([0, 0, 0], 'value'), block([1, 0, 0], 'exempt', true)]);
  assert.equal(blocks.solid.count, 1);
  assert.equal(blocks.faint.count, 1);
  assert.ok(Math.abs(alphaOf(blocks.faint, 0) - FAINT_OPACITY) < 1e-6);
  const material = blocks.faint.material as unknown as { transparent: boolean; depthWrite: boolean };
  assert.equal(material.transparent, true);
  assert.equal(material.depthWrite, false);
});

test('흐린 블록에는 반짝임이 없다', () => {
  const { blocks } = drawn([block([0, 0, 0], 'value', true)]);
  const material = blocks.faint.material as unknown as { clearcoat: number; specularIntensity: number };
  assert.equal(material.clearcoat, 0);
  assert.equal(material.specularIntensity, 0);
});

test('가리킬 수 있는 블록은 흐리지 않은 블록뿐이고 인스턴스의 순서대로 돌려준다', () => {
  const cells = [block([0, 0, 0], 'value', true, 'x'), block([1, 0, 0], 'value', false, 'y'), block([2, 0, 0], 'exempt', false, 'z')];
  const { solidCells } = drawn(cells);
  assert.deepEqual(solidCells.map(({ metric }) => metric), ['y', 'z']);
});

test('블록은 놓인 자리에 놓인다', () => {
  const { blocks } = drawn([block([1, -2, 3], 'value')]);
  const matrix = new Matrix4();
  blocks.solid.getMatrixAt(0, matrix);
  assert.deepEqual(new Vector3().setFromMatrixPosition(matrix).toArray(), [1, -2, 3]);
});

test('같은 칸을 다른 자리로 다시 놓으면 인스턴스가 그 자리로 옮겨진다', () => {
  const cells = [block([0, 0, 0], 'value')];
  const { blocks } = drawn(cells);
  const moved = new Map(placedOf(cells, 'slice'));
  for (const key of moved.keys()) moved.set(key, { at: [5, 0, 0], fade: 0 });
  blocks.place(moved);
  const matrix = new Matrix4();
  blocks.solid.getMatrixAt(0, matrix);
  assert.equal(new Vector3().setFromMatrixPosition(matrix).x, 5);
});

test('흐려지는 중인 블록은 옅은 쪽에 있고 그 흐림만큼 옅다', () => {
  const cells = [block([0, 0, 0], 'value')];
  const { blocks } = drawn(cells);
  const halfway = new Map(placedOf(cells, 'slice'));
  for (const key of halfway.keys()) halfway.set(key, { at: [0, 0, 0], fade: 0.5 });
  const solidCells = blocks.place(halfway);
  assert.equal(solidCells.length, 0);
  assert.equal(blocks.faint.count, 1);
  const alpha = alphaOf(blocks.faint, 0);
  assert.ok(alpha < 1 && alpha > FAINT_OPACITY);
});

test('블록의 색은 칸의 상태의 색이다', () => {
  const { blocks } = drawn([block([0, 0, 0], 'value'), block([1, 0, 0], 'exempt')]);
  const color = new Color();
  blocks.solid.getColorAt(1, color);
  assert.equal(color.getHex(), TONE_COLOR.exempt);
});

test('빈칸만 있으면 그릴 것이 하나도 없다', () => {
  assert.equal(createBlocks([empty([0, 0, 0]), empty([1, 0, 0])]).group.children.length, 0);
});

test('범위는 빈칸도 흐린 칸도 덮는다', () => {
  const points = cellExtent([block([0, 0, 0], 'value'), empty([5, 0, 0]), block([0, 0, -7], 'value', true)]);
  assert.ok(points.some(([x]) => x > 5));
  assert.ok(points.some(([, , z]) => z < -7));
});

test('블록 칸은 인스턴스의 순서대로 나오고 빈칸은 빠진다', () => {
  const cells = [block([0, 0, 0], 'value'), empty([1, 0, 0]), block([2, 0, 0], 'exempt')];

  assert.deepEqual(blockCells(cells).map(({ at }) => at), [[0, 0, 0], [2, 0, 0]]);
});

test('정면에서는 흐린 블록이 어느 물체에도 그려지지 않는다', () => {
  const cells = [block([0, 0, 0], 'value'), block([1, 0, 0], 'exempt', true)];
  const blocks = createBlocks(cells);
  const solidCells = blocks.place(placedOf(cells, 'front'));

  assert.equal(solidCells.length, 1);
  assert.equal(blocks.solid.count, 1);
  assert.equal(blocks.faint.count, 0);
});

test('전체와 단면에서는 흐린 블록이 옅게 남는다', () => {
  for (const mode of ['full', 'slice'] as const) {
    const cells = [block([1, 0, 0], 'exempt', true)];
    const blocks = createBlocks(cells);
    blocks.place(placedOf(cells, mode));

    assert.equal(blocks.faint.count, 1);
    assert.ok(Math.abs(alphaOf(blocks.faint, 0) - FAINT_OPACITY) < 1e-6);
  }
});

test('단면에서 정면으로 가는 중에는 흐린 블록이 옅음에서 사라짐 사이만큼 옅다', () => {
  const cells = [block([1, 0, 0], 'exempt', true)];
  const blocks = createBlocks(cells);
  const from = placedOf(cells, 'slice');
  const to = placedOf(cells, 'front');
  for (const key of from.keys()) blocks.place(new Map([[key, { at: [1, 0, 0], fade: ((from.get(key)?.fade ?? 0) + (to.get(key)?.fade ?? 0)) / 2 }]]));

  assert.equal(blocks.faint.count, 1);
  assert.ok(alphaOf(blocks.faint, 0) > 0.01 && alphaOf(blocks.faint, 0) < FAINT_OPACITY - 0.01);
});

test('값이 없던 칸에 값이 생기면 메시를 다시 만들지 않고 그 칸이 블록으로 그려진다', () => {
  const before = [empty([0, 0, 0]), block([1, 0, 0], 'value')];
  const blocks = createBlocks(before);
  blocks.place(placedOf(before, 'full'));
  const { solid, faint } = blocks;
  assert.equal(solid.count, 1);

  const after = [{ ...block([0, 0, 0], 'exempt'), metric: 'm0,0,0' }, block([1, 0, 0], 'value')];
  blocks.update(after);
  const picked = blocks.place(placedOf(after, 'full'));

  assert.equal(blocks.solid, solid);
  assert.equal(blocks.faint, faint);
  assert.equal(picked.length, 2);
  const color = new Color();
  blocks.solid.getColorAt(0, color);
  assert.equal(color.getHex(), TONE_COLOR.exempt);
});

test('블록이던 칸이 비면 그 칸은 더 그려지지 않는다', () => {
  const before = [block([0, 0, 0], 'value'), block([1, 0, 0], 'value')];
  const blocks = createBlocks(before);
  blocks.update([empty([0, 0, 0]), before[1]!]);
  const picked = blocks.place(placedOf([empty([0, 0, 0]), before[1]!], 'full'));

  assert.equal(picked.length, 1);
  assert.equal(blocks.solid.count, 1);
});

test('빈칸만 있던 메시에 값이 생기면 그릴 것이 붙는다', () => {
  const blocks = createBlocks([empty([0, 0, 0])]);
  assert.equal(blocks.group.children.length, 0);
  blocks.update([block([0, 0, 0], 'value')]);
  assert.equal(blocks.group.children.length, 2);
});
