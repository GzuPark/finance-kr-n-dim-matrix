import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PerspectiveCamera, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { poseOf, positionOf, startView } from '../src/renderer/camera.ts';
import { begin, frameAt, MOVEMENT_MS } from '../src/renderer/motion.ts';
import type { CameraPose, Frame } from '../src/renderer/motion.ts';

const FOV = 50;
const camera = new PerspectiveCamera(FOV, 1.5, 0.1, 1000);
const controls = new OrbitControls(camera);

/** What the screen's up is once the pose is put on the camera the way the renderer puts it there. */
function screenUp(pose: CameraPose): Vector3 {
  camera.position.copy(positionOf(pose));
  controls.target.set(...pose.target);
  controls.update();
  return new Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
}

const whole = startView([[-3, -3, -3], [3, 3, 3]], 1.5, FOV);
const START = poseOf(whole.target, whole.position);
/** The product slice faced from above, with the back of the cube at the top of the screen. */
const FROM_ABOVE = poseOf(new Vector3(0, 5, 0), new Vector3(0, 25, 0), [0, 0, -1]);
const at = (pose: CameraPose): Frame => ({ cells: new Map(), pose });
const degrees = (a: Vector3, b: Vector3) => (Math.acos(Math.min(1, a.dot(b))) * 180) / Math.PI;

for (const [name, from, to] of [['들어갈 때', START, FROM_ABOVE], ['나올 때', FROM_ABOVE, START]] as const) {
  test(`위에서 내려다보는 정면에 ${name} 화면의 위쪽이 한 프레임에 튀지 않는다`, () => {
    const movement = begin(at(from), at(to), 0, MOVEMENT_MS);
    const times = [...Array.from({ length: 91 }, (_, step) => step * 5), MOVEMENT_MS - 0.01, MOVEMENT_MS];
    const ups = [...new Set(times)].sort((a, b) => a - b).map((time) => screenUp(frameAt(movement, time).pose));
    const worst = Math.max(...ups.slice(1).map((up, index) => degrees(up, ups[index] as Vector3)));
    assert.ok(worst < 5, `한 걸음에 ${worst.toFixed(1)}도 돈다`);
  });
}

test('위에서 내려다보는 정면으로 가는 움직임의 끝은 화면의 위쪽이 면의 위쪽이다', () => {
  const end = screenUp(frameAt(begin(at(START), at(FROM_ABOVE), 0, MOVEMENT_MS), MOVEMENT_MS).pose);
  assert.ok(degrees(end, new Vector3(0, 0, -1)) < 1e-3);
});

test('위에서 내려다보는 정면으로 가는 동안 화면의 위쪽은 한 방향으로만 돈다', () => {
  const movement = begin(at(START), at(FROM_ABOVE), 0, MOVEMENT_MS);
  const goal = new Vector3(0, 0, -1);
  const left = Array.from({ length: 46 }, (_, step) => degrees(screenUp(frameAt(movement, step * 10).pose), goal));
  assert.ok(left.every((value, index) => index === 0 || value <= (left[index - 1] as number) + 1e-6), left.map((value) => value.toFixed(1)).join(' '));
});
