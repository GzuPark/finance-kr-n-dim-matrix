import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PerspectiveCamera } from 'three';

import { projectDiscs, toScreen } from '../src/renderer/overlap.ts';
import type { DiscPool } from '../src/renderer/overlap.ts';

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
