import assert from 'node:assert/strict';
import { test } from 'node:test';

import { chooseCorner } from '../src/renderer/corner.ts';
import type { Corner } from '../src/renderer/corner.ts';
import type { Point } from '../src/view/index.ts';

const DEGREES = Math.PI / 180;

/** The unit vector from the cube to a camera at `azimuth` around the vertical axis (0 is the +z side, 90 the +x side) and `elevation` above the horizon. */
const from = (azimuth: number, elevation: number): Point => [
  Math.sin(azimuth * DEGREES) * Math.cos(elevation * DEGREES),
  Math.sin(elevation * DEGREES),
  Math.cos(azimuth * DEGREES) * Math.cos(elevation * DEGREES),
];

const START: Point = [1, 1.45, 1.3];
const same = (a: Corner | undefined, b: Corner | undefined) => a !== undefined && b !== undefined && a.every((sign, index) => sign === b[index]);

/** A bar of the corner runs along an edge of the box. It can be seen if one of the two faces at the edge turns toward the camera. */
function visibleBars(corner: Corner, toward: Point): number {
  const facing = (axis: number) => corner[axis]! * toward[axis]! > 0.02;
  return ([0, 1, 2] as const).filter((own) => ([0, 1, 2] as const).filter((other) => other !== own).some(facing)).length;
}

test('위에서 보면 아래쪽 모서리를 고른다', () => {
  assert.equal(chooseCorner(START)[1], -1);
  assert.equal(chooseCorner(from(30, 20))[1], -1);
});

test('아래에서 올려 보면 위쪽 모서리를 고른다', () => {
  assert.equal(chooseCorner(from(30, -20))[1], 1);
  assert.equal(chooseCorner(from(200, -50))[1], 1);
});

test('시작 시점에서는 화면의 왼쪽 가까운 아래 모서리이다', () => {
  assert.deepEqual(chooseCorner(START), [-1, -1, 1]);
});

test('옆에서 보면 어느 쪽에서든 화면 왼쪽의 가까운 모서리를 고른다', () => {
  assert.deepEqual(chooseCorner(from(0, 15)), [-1, -1, 1]);
  assert.deepEqual(chooseCorner(from(90, 15)), [1, -1, 1]);
  assert.deepEqual(chooseCorner(from(180, 15)), [1, -1, -1]);
  assert.deepEqual(chooseCorner(from(270, 15)), [-1, -1, -1]);
});

test('눈높이에서 보면 아래 모서리와 위 모서리의 어느 쪽도 될 수 있지만 왼쪽 가까운 모서리는 같다', () => {
  const [x, , z] = chooseCorner(from(0, 0));

  assert.deepEqual([x, z], [-1, 1]);
});

test('어느 시점에서도 세 막대 가운데 둘 이상이 보이는 모서리를 고른다', () => {
  for (let elevation = -90; elevation <= 90; elevation += 5) {
    for (let azimuth = 0; azimuth < 360; azimuth += 5) {
      const toward = from(azimuth, elevation);
      const corner = chooseCorner(toward);

      assert.ok(visibleBars(corner, toward) >= 2, `방위 ${azimuth}도 고도 ${elevation}도 에서 ${corner.join()}`);
    }
  }
});

test('앞에서 고른 모서리가 시점이 돌아 가려지면 보이는 모서리로 옮긴다', () => {
  const hidden: Corner = [-1, -1, -1];
  const toward = from(45, 30);

  assert.ok(visibleBars(hidden, toward) < 2);
  assert.ok(visibleBars(chooseCorner(toward, hidden), toward) >= 2);
});

test('같은 시점을 다시 물으면 앞서 고른 모서리가 그대로이다', () => {
  for (let azimuth = 0; azimuth < 360; azimuth += 10) {
    const toward = from(azimuth, 35);
    const first = chooseCorner(toward);

    assert.deepEqual(chooseCorner(toward, first), first);
  }
});

test('조금 움직여서는 고른 모서리가 바뀌지 않는다', () => {
  for (let elevation = -80; elevation <= 80; elevation += 8) {
    for (let azimuth = 0; azimuth < 360; azimuth += 3) {
      const corner = chooseCorner(from(azimuth, elevation));

      for (const [dAzimuth, dElevation] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        assert.deepEqual(chooseCorner(from(azimuth + dAzimuth, elevation + dElevation), corner), corner, `방위 ${azimuth}도 고도 ${elevation}도 에서 ${dAzimuth},${dElevation} 움직임`);
      }
    }
  }
});

test('한 바퀴 돌 때 모서리가 바뀐 곳에서 조금 되돌려도 다시 바뀌지 않는다', () => {
  for (const elevation of [-40, 0, 20, 42, 65]) {
    let corner = chooseCorner(from(0, elevation));
    let changes = 0;
    for (let azimuth = 1; azimuth <= 360; azimuth += 1) {
      const next = chooseCorner(from(azimuth, elevation), corner);
      if (same(next, corner)) continue;
      changes += 1;
      assert.deepEqual(chooseCorner(from(azimuth - 3, elevation), next), next, `고도 ${elevation}도, 방위 ${azimuth}도 에서 바뀐 뒤 3도 되돌림`);
      corner = next;
    }
    assert.ok(changes >= 3 && changes <= 5, `고도 ${elevation}도 에서 한 바퀴에 ${changes}번 바뀐다`);
  }
});

test('바로 위나 아래에서는 앞서 고른 가로 쪽을 지키고 위아래만 보이는 쪽으로 옮긴다', () => {
  const before: Corner = [1, -1, -1];

  assert.deepEqual(chooseCorner([0, 1, 0], before), [1, 1, -1]);
  assert.deepEqual(chooseCorner([0, -1, 0], [1, 1, -1]), [1, -1, -1]);
});

test('바로 위에서 처음 고르면 화면 왼쪽의 가까운 쪽으로 정한다', () => {
  assert.deepEqual(chooseCorner([0, 1, 0]), [-1, 1, 1]);
});

test('크기가 다른 같은 방향은 같은 모서리를 고른다', () => {
  assert.deepEqual(chooseCorner([2, 2.9, 2.6]), chooseCorner(START));
});
