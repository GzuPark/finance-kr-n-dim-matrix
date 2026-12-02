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

test('화면 가장자리 가까이에 있는 블록의 원은 그 공이 화면에 덮는 곳을 모두 덮는다', () => {
  const camera = cameraAt([0, 0, 3]);
  const ball = { centre: [2.2, 0.4, 0] as const, radius: 0.65 };
  const pool: DiscPool = [];
  projectDiscs([ball.centre], ball.radius, camera, pool);
  const disc = pool[0]!;
  for (let step = 0; step < 64; step += 1) {
    const angle = (step * Math.PI * 2) / 64;
    for (const tilt of [-1, -0.5, 0, 0.5, 1]) {
      const edge: [number, number, number] = [
        ball.centre[0] + ball.radius * Math.cos(angle) * Math.sqrt(1 - tilt * tilt),
        ball.centre[1] + ball.radius * Math.sin(angle) * Math.sqrt(1 - tilt * tilt),
        ball.centre[2] + ball.radius * tilt,
      ];
      const seen: [number, number] = [0, 0];
      toScreen(edge, camera, seen);
      const away = Math.hypot(seen[0] - disc.center[0], seen[1] - disc.center[1]);
      assert.ok(away <= disc.radius + 1e-9, `${edge.map((c) => c.toFixed(2))} 은 원에서 ${(away - disc.radius).toFixed(3)} 벗어난다`);
    }
  }
});
