import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { PerspectiveCamera, Spherical, Sprite, Vector3 } from 'three';

import { buildAxes } from '../src/renderer/axes.ts';
import { startView } from '../src/renderer/camera.ts';
import { BEVEL_RADIUS, CELL_EDGE } from '../src/renderer/cells.ts';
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

/** A block is a rounded box: a core reaching `CORE` from its centre each way, swept by a ball of `BEVEL_RADIUS`. */
const CORE = CELL_EDGE / 2 - BEVEL_RADIUS;
const DIRECTIONS = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => new Vector3(x, y, z)))).filter((d) => d.lengthSq() > 0).map((d) => d.normalize());
/** Points on the surface of a block around `centre` whose hull is its outline. */
const outlinePoints = (centre: Centre): Vector3[] =>
  [-CORE, CORE].flatMap((x) => [-CORE, CORE].flatMap((y) => [-CORE, CORE].flatMap((z) => DIRECTIONS.map((d) => new Vector3(centre[0] + x, centre[1] + y, centre[2] + z).addScaledVector(d, BEVEL_RADIUS)))));

type Flat = readonly [number, number];

/** Where `point` lands on the screen, in units equally long across and up. */
const flat = (point: Vector3, camera: PerspectiveCamera): Flat => {
  const { x, y } = point.clone().project(camera);
  return [x * camera.aspect, y];
};

/** The convex hull of `points`, counter-clockwise. */
function hull(points: readonly Flat[]): Flat[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Flat, a: Flat, b: Flat) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Flat[]): Flat[] => {
    const out: Flat[] = [];
    for (const point of list) {
      while (out.length >= 2 && cross(out.at(-2)!, out.at(-1)!, point) <= 0) out.pop();
      out.push(point);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

/** Whether two convex polygons share any point: no edge of either separates them. */
function overlaps(a: readonly Flat[], b: readonly Flat[]): boolean {
  for (const polygon of [a, b]) {
    for (let index = 0; index < polygon.length; index += 1) {
      const [p, q] = [polygon[index]!, polygon[(index + 1) % polygon.length]!];
      const axis: Flat = [q[1] - p[1], p[0] - q[0]];
      const range = (list: readonly Flat[]) => list.map(([x, y]) => x * axis[0] + y * axis[1]);
      if (Math.max(...range(a)) < Math.min(...range(b)) || Math.max(...range(b)) < Math.min(...range(a))) return false;
    }
  }
  return true;
}

type Centre = readonly [number, number, number];

/** A cube of 4 × 3 × 5 blocks around the origin, and its frame 0.6 past the outer blocks' centres. */
const BLOCKS: readonly Centre[] = [0, 1, 2, 3].flatMap((x) => [0, 1, 2].flatMap((y) => [0, 1, 2, 3, 4].map((z): Centre => [x - 1.5, y - 1, z - 2])));
const CUBE: CubeFrame = { min: [-2.1, -1.6, -2.6], max: [2.1, 1.6, 2.6] };

/** The blocks of the cube with one outer slice pulled two cells out along `axis`: accounts left, products up, metrics forward. */
function pulled(axis: 0 | 1 | 2): readonly Centre[] {
  const [outer, way] = ([[-1.5, -2], [1, 2], [2, 2]] as const)[axis];
  return BLOCKS.map((block) => block.map((at, index) => (index === axis && at === outer ? at + way : at)) as unknown as Centre);
}

const CUBES: readonly (readonly [string, readonly Centre[]])[] = [
  ['블록이 모두 제자리인', BLOCKS],
  ['계좌 단면을 꺼낸', pulled(0)],
  ['상품 단면을 꺼낸', pulled(1)],
  ['항목 단면을 꺼낸', pulled(2)],
];

/** Where the camera looks from: the start view's height, and from high above and below the cube. */
const HEIGHTS: readonly (readonly [string, number | undefined])[] = [
  ['시작 높이', undefined],
  ['위', 0.25],
  ['아래', 2.4],
];

for (const [name, blocks] of CUBES) {
  test(`${name} 큐브를 두 화면 비와 세 높이와 두 거리에서 한 바퀴 도는 동안 보이는 제목 배지는 블록의 윤곽에 닿지 않는다`, () => {
    for (const aspect of [1, 2.4]) {
      const axes = buildAxes(AXES, CUBE, blocks, 'dark');
      const start = startView(axes.extent, aspect, FOV);
      const camera = new PerspectiveCamera(FOV, aspect, 0.1, 1000);
      for (const [height, polar] of HEIGHTS) {
        const around = new Spherical().setFromVector3(start.position.clone().sub(start.target));
        if (polar !== undefined) around.phi = polar;
        for (let view = 0; view < 64; view += 1) {
          const [step, near] = [view % 32, view < 32 ? 1 : 0.5];
          const where = `화면 비 ${aspect}, ${height}, 거리 ${near}배의 ${step}번째 방향에서`;
          const offset = new Vector3().setFromSpherical(new Spherical(around.radius * near, around.phi, around.theta + (step * Math.PI * 2) / 32));
          camera.position.copy(start.target).add(offset);
          camera.lookAt(start.target);
          camera.updateMatrixWorld();
          camera.updateProjectionMatrix();
          axes.face(camera);

          const pills = axes.group.children.filter((child): child is Sprite => child instanceof Sprite && child.material.depthTest === false && child.visible);
          if (near === 1) assert.ok(pills.length >= 2, `${where} 배지가 ${pills.length}개만 보인다`);
          for (const pill of pills) {
            const box = hull(screenCorners(pill, camera).map((corner) => [corner.x * camera.aspect, corner.y] as const));
            for (const block of blocks) {
              const outline = hull(outlinePoints(block).map((point) => flat(point, camera)));
              assert.ok(!overlaps(box, outline), `${where} 배지가 ${block.join(',')} 의 블록에 닿는다`);
            }
          }
        }
      }
    }
  });
}
