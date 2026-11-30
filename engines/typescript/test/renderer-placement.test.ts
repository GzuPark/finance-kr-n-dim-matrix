import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PerspectiveCamera } from 'three';

import { chooseEdge, edgeRank, fitEdge } from '../src/renderer/placement.ts';
import type { Placed } from '../src/renderer/placement.ts';
import type { Disc, ScreenPoint } from '../src/renderer/overlap.ts';

test('모서리마다 점수가 같으면 첫 모서리를 고른다', () => {
  assert.equal(chooseEdge([3, 3, 3], undefined), 0);
});

test('점수가 가장 높은 모서리가 여럿이면 가장 앞선 것을 고른다', () => {
  assert.equal(chooseEdge([1, 4, 4, 2], undefined), 1);
});

test('앞서 쓴 모서리와 비긴 모서리가 있으면 앞서 쓴 모서리를 지킨다', () => {
  assert.equal(chooseEdge([3, 3, 3], 2), 2);
});

test('앞서 쓴 모서리가 홀로 가장 많으면 그대로 지킨다', () => {
  assert.equal(chooseEdge([1, 2, 5], 2), 2);
});

test('다른 모서리가 앞서 쓴 모서리보다 더 높으면 옮긴다', () => {
  assert.equal(chooseEdge([2, 3, 1], 2), 1);
});

test('앞서 쓴 모서리보다 많은 모서리가 여럿이면 가장 많은 것 가운데 앞선 것으로 옮긴다', () => {
  assert.equal(chooseEdge([4, 1, 4, 2], 3), 0);
});

test('모서리가 하나뿐이면 그 모서리를 고른다', () => {
  assert.equal(chooseEdge([0], undefined), 0);
  assert.equal(chooseEdge([0], 0), 0);
});

const CAMERA = (() => {
  const camera = new PerspectiveCamera(50, 1, 0.1, 1000);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return camera;
})();
const SIZES = { title: { width: 2, height: 0.5 }, gap: 0.2, clearance: 0.1, lineReach: 0.1 };
const EDGE = { from: [0, 2, 0], to: [0, -2, 0], away: [1, 0, 0] } as const;
const nothing = (): Placed => ({ lines: [], boxes: [] });
const discAt = (x: number, y: number): Disc => ({ center: [x, y], radius: 0.3 });

test('아무것도 가리지 않는 모서리는 점수 2이고 제목은 선의 away 쪽에 놓인다', () => {
  const fit = fitEdge(EDGE, SIZES, CAMERA, [], 0, nothing());

  assert.equal(fit.score, 2);
  assert.ok(fit.spot !== undefined && fit.spot.box.minX > fit.middle[0]);
});

test('선가 블록을 지나면 점수 0이다', () => {
  assert.equal(fitEdge(EDGE, SIZES, CAMERA, [discAt(0, 0)], 1, nothing()).score, 0);
});

test('제목이 블록 위에 놓이게 되면 비켜 놓이고 어디로 밀어도 닿으면 점수 1이다', () => {
  const clear = fitEdge(EDGE, SIZES, CAMERA, [], 0, nothing());
  const { minX, minY, maxY } = clear.spot!.box;
  const pushed = fitEdge(EDGE, SIZES, CAMERA, [{ center: [minX + 0.02, (minY + maxY) / 2], radius: 0.03 }], 1, nothing());

  assert.equal(pushed.score, 2);
  assert.ok(pushed.spot!.box.minX > clear.spot!.box.minX);
  assert.equal(fitEdge(EDGE, SIZES, CAMERA, [{ center: [1.5, 0], radius: 1.4 }], 1, nothing()).score, 1);
});

test('블록의 수를 세는 만큼만 본다', () => {
  assert.equal(fitEdge(EDGE, SIZES, CAMERA, [discAt(0, 0)], 0, nothing()).score, 2);
});

test('앞서 놓인 제목이 어디로 밀어도 닿으면 점수 1이다', () => {
  const box = fitEdge(EDGE, SIZES, CAMERA, [], 0, nothing()).spot!.box;
  const wall = { minX: box.minX + 0.01, minY: -5, maxX: box.minX + 10, maxY: 5 };

  assert.equal(fitEdge(EDGE, SIZES, CAMERA, [], 0, { lines: [], boxes: [wall] }).score, 1);
});

test('앞서 놓인 선가 어디로 밀어도 닿으면 점수 1이고 비켜 가면 제목이 밀려난다', () => {
  const box = fitEdge(EDGE, SIZES, CAMERA, [], 0, nothing()).spot!.box;
  const y = (box.minY + box.maxY) / 2;
  const along: readonly [ScreenPoint, ScreenPoint] = [[box.minX - 0.1, y], [box.minX + 10, y]];
  const across: readonly [ScreenPoint, ScreenPoint] = [[box.minX + 0.02, y - 1], [box.minX + 0.02, y + 1]];

  assert.equal(fitEdge(EDGE, SIZES, CAMERA, [], 0, { lines: [{ segment: along, halfThickness: 0.01 }], boxes: [] }).score, 1);
  const pushed = fitEdge(EDGE, SIZES, CAMERA, [], 0, { lines: [{ segment: across, halfThickness: 0.01 }], boxes: [] });
  assert.equal(pushed.score, 2);
  assert.ok(pushed.spot!.box.minX > box.minX);
});

test('앞서 놓인 제목이 선를 덮으면 점수 0이다', () => {
  const box = { minX: -1, minY: -1, maxX: 1, maxY: 1 };

  assert.equal(fitEdge(EDGE, SIZES, CAMERA, [], 0, { lines: [], boxes: [box] }).score, 0);
});

test('카메라 뒤에 있는 점이 있으면 점수 0이고 선의 선분이 없다', () => {
  const behind = { from: [0, 2, 20], to: [0, -2, 20], away: [1, 0, 0] } as const;
  const fit = fitEdge(behind, SIZES, CAMERA, [], 0, nothing());

  assert.equal(fit.score, 0);
  assert.equal(fit.segment, undefined);
});

test('방향이 화면에서 선와 나란하면 제목 자리가 없고 점수는 1이다', () => {
  const lying = { from: [0, 2, 0], to: [0, -2, 0], away: [0, 0, 1] } as const;
  const fit = fitEdge(lying, SIZES, CAMERA, [], 0, nothing());

  assert.equal(fit.spot, undefined);
  assert.equal(fit.score, 1);
});

test('모든 블록을 비껴가는 정도가 같으면 단면의 블록을 더 비껴가는 모서리가 앞선다', () => {
  assert.ok(edgeRank(0, 2) > edgeRank(0, 0));
  assert.ok(edgeRank(1, 1) > edgeRank(1, 0));
});

test('모든 블록을 비껴가는 정도가 단면만 비껴가는 정도보다 먼저이다', () => {
  assert.ok(edgeRank(1, 0) > edgeRank(0, 2));
  assert.ok(edgeRank(2, 0) > edgeRank(1, 2));
});

test('선이 블록에 걸려도 제목을 둘 자리가 있는 모서리가 제목 자리가 없는 모서리보다 낫다', () => {
  assert.ok(edgeRank(0, 0, true) > edgeRank(1, 1, false));
});

test('제목 자리가 같으면 선이 블록에 걸리지 않는 모서리가 낫다', () => {
  assert.ok(edgeRank(2, 2, true) > edgeRank(0, 0, true));
  assert.ok(edgeRank(1, 1, false) > edgeRank(0, 0, false));
});
