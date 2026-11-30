import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PerspectiveCamera, Vector3 } from 'three';

import { frontView, startView } from '../src/renderer/camera.ts';
import type { CubeFocus } from '../src/view/index.ts';

const FOV = 50;
const FOCUS: CubeFocus = { center: [1, -2, 5], toward: [0, 0, 1], up: [0, 1, 0], width: 6, height: 8 };
const around = { minX: -3 - 2.5, maxX: 3, minY: -4, maxY: 4 + 1.2 };

function cameraFor(focus: CubeFocus, box: typeof around | undefined, aspect: number) {
  const view = frontView(focus, box, aspect, FOV);
  const camera = new PerspectiveCamera(FOV, aspect, 0.1, 1000);
  camera.position.copy(view.position);
  camera.lookAt(view.target);
  camera.updateMatrixWorld();
  return { view, camera };
}

const right = (focus: CubeFocus) => new Vector3(...focus.up).cross(new Vector3(...focus.toward));

function corners(focus: CubeFocus, box: { minX: number; maxX: number; minY: number; maxY: number }): Vector3[] {
  const across = right(focus);
  const up = new Vector3(...focus.up);
  return [box.minX, box.maxX].flatMap((x) => [box.minY, box.maxY].map((y) => new Vector3(...focus.center).addScaledVector(across, x).addScaledVector(up, y)));
}

for (const aspect of [0.5, 1, 2.4]) {
  test(`가로세로 비가 ${aspect} 일 때 면의 네 모서리와 이름이 들어갈 자리가 화면 안에 든다`, () => {
    const { camera } = cameraFor(FOCUS, around, aspect);
    for (const corner of corners(FOCUS, around)) {
      const ndc = corner.clone().project(camera);
      assert.ok(Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1, `${ndc.x}, ${ndc.y}`);
    }
  });

  test(`가로세로 비가 ${aspect} 일 때 면은 화면에서 너무 작지 않다`, () => {
    const { camera } = cameraFor(FOCUS, undefined, aspect);
    const ndc = corners(FOCUS, { minX: -3, maxX: 3, minY: -4, maxY: 4 }).map((corner) => corner.project(camera));
    const wide = Math.max(...ndc.map(({ x }) => x)) - Math.min(...ndc.map(({ x }) => x));
    const tall = Math.max(...ndc.map(({ y }) => y)) - Math.min(...ndc.map(({ y }) => y));
    assert.ok(Math.max(wide, tall) > 1.6, `${wide}, ${tall}`);
  });
}

test('면을 마주 보는 시점은 면에서 보는 쪽에 서서 면의 가운데를 본다', () => {
  const view = frontView(FOCUS, undefined, 1, FOV);
  const offset = view.position.clone().sub(view.target).normalize();
  assert.deepEqual(offset.toArray().map((value) => Math.round(value * 1e6) / 1e6), [0, 0, 1]);
  assert.deepEqual(view.target.toArray().map((value) => Math.round(value * 1e6) / 1e6), [1, -2, 5]);
});

test('이름이 한쪽으로 치우치면 시선은 그 쪽으로 옮겨 면 안의 같은 판에 머문다', () => {
  const { view } = cameraFor(FOCUS, around, 1);
  assert.ok(view.target.x < 1, '이름이 왼쪽에 있으므로 시선도 왼쪽으로 간다');
  assert.equal(view.target.z, 5);
});

test('위에서 보는 면도 시선이 면에 수직이다', () => {
  const focus: CubeFocus = { center: [0, 3, 0], toward: [0, 1, 0], up: [0, 0, -1], width: 4, height: 4 };
  const { view } = cameraFor(focus, undefined, 1.5);
  assert.deepEqual(view.position.clone().sub(view.target).normalize().toArray().map(Math.abs), [0, 1, 0]);
});

test('시작 시점의 방향을 정할 수 있다', () => {
  const view = startView([[-1, -1, -1], [1, 1, 1]], 1, FOV, [0, 0, 1]);
  assert.deepEqual(view.position.clone().sub(view.target).normalize().toArray().map((value) => Math.round(value * 1e6) / 1e6), [0, 0, 1]);
});
