import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { PerspectiveCamera, Sprite, Vector3 } from 'three';

import { buildAxes } from '../src/renderer/axes.ts';
import { startView } from '../src/renderer/camera.ts';
import type { CubeAxis, CubeFrame } from '../src/view/index.ts';

const FOV = 50;
const AXES: readonly CubeAxis[] = [
  { axis: 'account', text: '계좌' },
  { axis: 'product', text: '상품' },
  { axis: 'metric', text: '항목' },
];
const FRAMES: readonly (readonly [string, CubeFrame])[] = [
  ['정육면체', { min: [-3, -3, -3], max: [3, 3, 3] }],
  ['납작한 상자', { min: [-5, -0.6, -2], max: [5, 0.6, 2] }],
  ['키가 큰 상자', { min: [-0.6, -4, -0.6], max: [0.6, 4, 0.6] }],
];

const original = Object.getOwnPropertyDescriptor(globalThis, 'document');

before(() => {
  const noop = () => undefined;
  const context = new Proxy({} as Record<string, unknown>, {
    get: (target, name: string) => {
      if (name === 'measureText') return (text: string) => ({ width: text.length * 34 * 3 });
      if (name === 'createRadialGradient') return () => ({ addColorStop: noop });
      return target[name] ?? noop;
    },
    set: (target, name: string, value) => {
      target[name] = value;
      return true;
    },
  });
  Object.defineProperty(globalThis, 'document', { value: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) }, configurable: true });
});

after(() => {
  if (original) Object.defineProperty(globalThis, 'document', original);
  else Reflect.deleteProperty(globalThis, 'document');
});

/** The four corners of what a sprite covers, in normalised screen coordinates. */
function screenCorners(sprite: Sprite, camera: PerspectiveCamera): Vector3[] {
  const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const up = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const { x: width, y: height } = sprite.scale;
  return [0, 1].flatMap((across) =>
    [0, 1].map((high) =>
      sprite.position
        .clone()
        .addScaledVector(right, (across - sprite.center.x) * width)
        .addScaledVector(up, (high - sprite.center.y) * height)
        .project(camera),
    ),
  );
}

for (const [name, frame] of FRAMES) {
  for (const aspect of [0.5, 1, 2.4]) {
    test(`${name} 틀은 가로세로 비 ${aspect} 의 시작 시점에서 틀과 제목 배지가 화면 밖으로 잘리지 않는다`, () => {
      const axes = buildAxes(AXES, frame, [], 'dark');
      const view = startView(axes.extent, aspect, FOV);
      const camera = new PerspectiveCamera(FOV, aspect, 0.1, 1000);
      camera.position.copy(view.position);
      camera.lookAt(view.target);
      camera.updateMatrixWorld();
      camera.updateProjectionMatrix();

      axes.face(camera);

      for (const x of [frame.min[0], frame.max[0]]) {
        for (const y of [frame.min[1], frame.max[1]]) {
          for (const z of [frame.min[2], frame.max[2]]) {
            const point = new Vector3(x, y, z).project(camera);
            assert.ok(Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1, `틀의 꼭짓점 ${x},${y},${z} 가 화면 밖에 있다`);
          }
        }
      }
      const pills = axes.group.children.filter((child): child is Sprite => child instanceof Sprite && child.material.depthTest === false);
      assert.equal(pills.length, 3);
      assert.ok(pills.every((pill) => pill.visible));
      for (const pill of pills) {
        for (const { x, y } of screenCorners(pill, camera)) assert.ok(Math.abs(x) <= 1 && Math.abs(y) <= 1, `배지가 화면 밖에 걸친다 (${x.toFixed(2)}, ${y.toFixed(2)})`);
      }
    });
  }
}
