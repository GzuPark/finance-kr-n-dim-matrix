import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PerspectiveCamera, Vector3 } from 'three';

import { boundsKey, reframe, startView } from '../src/renderer/camera.ts';
import type { Point } from '../src/view/index.ts';

const FOV = 50;
const CORNERS: readonly Point[] = [
  [-3, -2, -1],
  [3, 2, 1],
];

function framed(points: readonly Point[], aspect: number) {
  const view = startView(points, aspect, FOV);
  const camera = new PerspectiveCamera(FOV, aspect, 0.1, 1000);
  camera.position.copy(view.position);
  camera.lookAt(view.target);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  return { view, camera };
}

function insideScreen(camera: PerspectiveCamera, point: Point): boolean {
  const ndc = new Vector3(...point).project(camera);
  return Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1 && ndc.z < 1;
}

for (const aspect of [0.5, 1, 2.4]) {
  test(`가로세로 비가 ${aspect} 일 때 모든 점이 화면 안에 든다`, () => {
    const { camera } = framed(CORNERS, aspect);
    const all: Point[] = [];
    for (const x of [-3, 3]) for (const y of [-2, 2]) for (const z of [-1, 1]) all.push([x, y, z]);
    assert.ok(all.every((point) => insideScreen(camera, point)));
  });
}

test('시선은 점들의 경계의 가운데를 본다', () => {
  assert.deepEqual(startView([[0, 0, 0], [4, 2, -2]], 1, FOV).target.toArray(), [2, 1, -1]);
});

test('시작 자리는 앞쪽 오른쪽 위에 있다', () => {
  const { target, position } = startView(CORNERS, 1, FOV);
  const offset = position.clone().sub(target);
  assert.ok(offset.x > 0 && offset.y > 0 && offset.z > 0);
});

test('경계가 같으면 같은 키이고 달라지면 다른 키이다', () => {
  assert.equal(boundsKey(CORNERS), boundsKey([[3, 2, 1], [-3, -2, -1], [0, 0, 0]]));
  assert.notEqual(boundsKey(CORNERS), boundsKey([[-3, -2, -1], [4, 2, 1]]));
});

test('점이 하나도 없어도 시작 자리와 시선이 유한하다', () => {
  const { target, position, radius } = startView([], 1, FOV);
  assert.ok([...target.toArray(), ...position.toArray(), radius].every(Number.isFinite));
});

test('점이 없을 때의 키는 점이 있을 때의 키와 다르다', () => {
  assert.notEqual(boundsKey([]), boundsKey([[0, 0, 0]]));
});

for (const aspect of [0.5, 1, 2.4]) {
  test(`가로세로 비가 ${aspect} 일 때 경계의 모서리 하나는 화면 가장자리에 닿는다`, () => {
    const { camera } = framed(CORNERS, aspect);
    const reach: number[] = [];
    for (const x of [-3, 3]) for (const y of [-2, 2]) for (const z of [-1, 1]) {
      const ndc = new Vector3(x, y, z).project(camera);
      reach.push(Math.abs(ndc.x), Math.abs(ndc.y));
    }
    assert.ok(Math.max(...reach) > 0.9, `가장 먼 모서리가 ${Math.max(...reach)}`);
  });
}

test('처음 크기를 얻으면 사용자가 움직였든 아니든 시점을 맞춘다', () => {
  assert.equal(reframe(undefined, 0.4, false), 'fit');
  assert.equal(reframe(undefined, 0.4, true), 'fit');
});

test('가로세로 비가 바뀌고 사용자가 시점을 움직이지 않았으면 다시 맞춘다', () => {
  assert.equal(reframe(2, 0.5, false), 'fit');
});

test('사용자가 시점을 움직였으면 가로세로 비가 바뀌어도 확대 한도만 고친다', () => {
  assert.equal(reframe(2, 0.5, true), 'limits');
});

test('가로세로 비가 그대로이면 시점도 한도도 그대로 둔다', () => {
  assert.equal(reframe(2, 2, false), 'none');
  assert.equal(reframe(2, 2, true), 'none');
});
