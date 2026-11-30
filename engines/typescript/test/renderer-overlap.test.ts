import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PerspectiveCamera } from 'three';

import { overlapsAny, projectDiscs, segmentsOverlap, textSegment, toScreen } from '../src/renderer/overlap.ts';
import type { Disc, DiscPool } from '../src/renderer/overlap.ts';

const disc = (x: number, y: number, radius = 0.5): Disc => ({ center: [x, y], radius });
const flat = [[0, 0], [4, 0]] as const;

test('글 한가운데에 놓인 블록은 글과 겹친다', () => {
  assert.equal(overlapsAny(flat, 0.2, [disc(2, 0)]), true);
});

test('글 옆으로 충분히 떨어진 블록은 겹치지 않는다', () => {
  assert.equal(overlapsAny(flat, 0.2, [disc(2, 1)]), false);
});

test('글의 두께만큼 가까워지면 겹치고 그 너머는 겹치지 않는다', () => {
  assert.equal(overlapsAny(flat, 0.2, [disc(2, 0.69)]), true);
  assert.equal(overlapsAny(flat, 0.2, [disc(2, 0.71)]), false);
});

test('글의 끝 바로 밖에서 반지름이 닿으면 겹친다', () => {
  assert.equal(overlapsAny(flat, 0.2, [disc(4.69, 0)]), true);
  assert.equal(overlapsAny(flat, 0.2, [disc(4.71, 0)]), false);
  assert.equal(overlapsAny(flat, 0.2, [disc(-0.71, 0)]), false);
});

test('기울어진 글은 기울어진 줄을 따라 겹침을 가린다', () => {
  const slanted = [[0, 0], [3, 3]] as const;
  assert.equal(overlapsAny(slanted, 0.1, [disc(1.5, 1.5)]), true);
  assert.equal(overlapsAny(slanted, 0.1, [disc(3, 0)]), false);
  assert.equal(overlapsAny(slanted, 0.1, [disc(0, 3)]), false);
});

test('길이가 없는 글도 한 점으로 겹침을 가린다', () => {
  assert.equal(overlapsAny([[1, 1], [1, 1]], 0.2, [disc(1, 1.3)]), true);
  assert.equal(overlapsAny([[1, 1], [1, 1]], 0.2, [disc(1, 2)]), false);
});

test('블록이 없으면 겹치지 않고 하나라도 겹치면 겹친다', () => {
  assert.equal(overlapsAny(flat, 0.2, []), false);
  assert.equal(overlapsAny(flat, 0.2, [disc(2, 5), disc(3, 0)]), true);
});

test('앞 끝을 자리에 둔 글은 기울기 방향으로 뻗는다', () => {
  const [from, to] = textSegment([1, 2], [0, 0.5], 0, 3);
  assert.deepEqual(from, [1, 2]);
  assert.deepEqual(to, [4, 2]);
});

test('뒤 끝을 자리에 둔 글은 반대쪽으로 뻗는다', () => {
  assert.deepEqual(textSegment([1, 2], [1, 0.5], 0, 3)[1], [-2, 2]);
});

test('기울인 글은 사십오도 위쪽으로 뻗고 뒤 끝을 둔 글은 아래쪽으로 뻗는다', () => {
  const [, up] = textSegment([0, 0], [0, 0.5], Math.PI / 4, Math.SQRT2);
  assert.ok(Math.abs(up[0] - 1) < 1e-9 && Math.abs(up[1] - 1) < 1e-9);
  const [, down] = textSegment([0, 0], [1, 0.5], Math.PI / 4, Math.SQRT2);
  assert.ok(Math.abs(down[0] + 1) < 1e-9 && Math.abs(down[1] + 1) < 1e-9);
});

function cameraAt(position: readonly [number, number, number]): PerspectiveCamera {
  const camera = new PerspectiveCamera(50, 2, 0.1, 1000);
  camera.position.set(...position);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return camera;
}

test('카메라 앞의 블록은 화면에 놓이고 멀수록 반지름이 작다', () => {
  const pool: DiscPool = [];
  const camera = cameraAt([0, 0, 10]);
  const count = projectDiscs([[0, 0, 0], [0, 0, -10]], 0.5, camera, pool);
  assert.equal(count, 2);
  assert.ok(Math.abs(pool[0]!.center[0]) < 1e-9 && Math.abs(pool[0]!.center[1]) < 1e-9);
  assert.ok(pool[0]!.radius > pool[1]!.radius);
});

test('카메라 뒤의 블록은 세지 않는다', () => {
  const pool: DiscPool = [];
  const count = projectDiscs([[0, 0, 20], [0, 0, 0]], 0.5, cameraAt([0, 0, 10]), pool);
  assert.equal(count, 1);
  assert.ok(Math.abs(pool[0]!.center[0]) < 1e-9);
});

test('화면의 가로는 세로와 같은 단위이다', () => {
  const pool: DiscPool = [];
  projectDiscs([[2, 0, 0], [0, 2, 0]], 0.5, cameraAt([0, 0, 10]), pool);
  assert.ok(Math.abs(pool[0]!.center[0] - pool[1]!.center[1]) < 1e-9);
});

test('카메라 뒤의 점은 화면에 자리가 없다', () => {
  assert.equal(toScreen([0, 0, 20], cameraAt([0, 0, 10]), [0, 0]), undefined);
});

test('앞 칸이 줄어든 풀은 앞의 디스크만 본다', () => {
  const discs: Disc[] = [disc(2, 0), disc(2, 0)];
  assert.equal(overlapsAny(flat, 0.2, discs, 0), false);
  assert.equal(overlapsAny(flat, 0.2, discs, 1), true);
});

test('엇갈려 지나가는 두 글은 겹친다', () => {
  assert.equal(segmentsOverlap(flat, 0.1, [[2, -1], [2, 1]], 0.1), true);
});

test('나란히 떨어진 두 글은 두께의 합보다 멀면 겹치지 않는다', () => {
  assert.equal(segmentsOverlap(flat, 0.2, [[0, 1], [4, 1]], 0.2), false);
});

test('나란한 두 글은 두께의 합만큼 가까워지면 겹친다', () => {
  assert.equal(segmentsOverlap(flat, 0.2, [[0, 0.39], [4, 0.39]], 0.2), true);
  assert.equal(segmentsOverlap(flat, 0.2, [[0, 0.41], [4, 0.41]], 0.2), false);
});

test('끝과 끝이 이어진 두 글은 두께의 합만큼 벌어지면 겹치고 그 너머는 겹치지 않는다', () => {
  assert.equal(segmentsOverlap(flat, 0.2, [[4.39, 0], [8, 0]], 0.2), true);
  assert.equal(segmentsOverlap(flat, 0.2, [[4.41, 0], [8, 0]], 0.2), false);
});

test('한 글의 끝이 다른 글의 옆을 스치듯 비껴가면 겹치지 않는다', () => {
  assert.equal(segmentsOverlap(flat, 0.1, [[4.5, 1], [6, 3]], 0.1), false);
  assert.equal(segmentsOverlap(flat, 0.1, [[2, 0.3], [2, 3]], 0.1), false);
  assert.equal(segmentsOverlap(flat, 0.1, [[2, 0.15], [2, 3]], 0.1), true);
});

test('길이가 없는 글은 한 점으로 다른 글과 겹침을 가린다', () => {
  assert.equal(segmentsOverlap([[2, 0.3], [2, 0.3]], 0.2, flat, 0.2), true);
  assert.equal(segmentsOverlap([[2, 1], [2, 1]], 0.2, flat, 0.2), false);
  assert.equal(segmentsOverlap([[2, 1], [2, 1]], 0.2, [[3, 1], [3, 1]], 0.2), false);
  assert.equal(segmentsOverlap([[2, 1], [2, 1]], 0.2, [[2.3, 1], [2.3, 1]], 0.2), true);
});
