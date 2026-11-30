import assert from 'node:assert/strict';
import { test } from 'node:test';

import { boxesOverlap, boxOf, boxTouchesDisc, boxTouchesSegment, placeTitle, titleAnchor } from '../src/renderer/title.ts';
import type { ScreenPoint } from '../src/renderer/overlap.ts';

const SIZE = { width: 2, height: 0.5 };
const SPACING = { gap: 0.3, clearance: 0.2 };
const upright: readonly [ScreenPoint, ScreenPoint] = [[0, -2], [0, 2]];

test('거의 가로로 뻗는 쪽에는 가까운 가로 끝을 자리에 두고 세로로 가운데를 맞춘다', () => {
  assert.deepEqual(titleAnchor([1, 0.2]), [0, 0.5]);
  assert.deepEqual(titleAnchor([-1, -0.2]), [1, 0.5]);
});

test('거의 세로로 뻗는 쪽에는 가까운 세로 끝을 자리에 두고 가로로 가운데를 맞춘다', () => {
  assert.deepEqual(titleAnchor([0.2, 1]), [0.5, 0]);
  assert.deepEqual(titleAnchor([-0.2, -1]), [0.5, 1]);
});

test('비스듬히 뻗는 쪽에는 가까운 모서리를 자리에 둔다', () => {
  assert.deepEqual(titleAnchor([1, 1]), [0, 0]);
  assert.deepEqual(titleAnchor([-1, 0.8]), [1, 0]);
  assert.deepEqual(titleAnchor([1, -1]), [0, 1]);
});

test('상자는 자리에서 앵커의 반대쪽으로 자란다', () => {
  assert.deepEqual(boxOf([1, 1], [0, 0.5], SIZE), { minX: 1, minY: 0.75, maxX: 3, maxY: 1.25 });
  assert.deepEqual(boxOf([1, 1], [0.5, 1], SIZE), { minX: 0, minY: 0.5, maxX: 2, maxY: 1 });
});

test('세로 화살표의 제목은 화살표 옆으로 간격을 두고 가운데 높이에 놓인다', () => {
  const spot = placeTitle(upright, [1, 0], SIZE, SPACING)!;

  assert.deepEqual(spot.center, [0, 0.5]);
  assert.ok(spot.box.minX >= SPACING.gap - 1e-9);
  assert.ok(Math.abs((spot.box.minY + spot.box.maxY) / 2) < 1e-9);
});

test('가로 화살표의 제목은 화살표 위로 놓이고 아래쪽 방향이면 아래로 놓인다', () => {
  const flat: readonly [ScreenPoint, ScreenPoint] = [[-2, 0], [2, 0]];

  assert.ok(placeTitle(flat, [0, 1], SIZE, SPACING)!.box.minY >= SPACING.gap - 1e-9);
  assert.ok(placeTitle(flat, [0, -1], SIZE, SPACING)!.box.maxY <= -SPACING.gap + 1e-9);
});

test('방향이 화살표에 비스듬해도 제목은 화살표에 수직인 쪽으로 밀려난다', () => {
  const spot = placeTitle(upright, [1, 2], SIZE, SPACING)!;

  assert.ok(spot.box.minX >= SPACING.gap - 1e-9);
});

test('방향이 화살표와 같은 쪽으로 누우면 자리를 정하지 않는다', () => {
  assert.equal(placeTitle(upright, [0.05, 1], SIZE, SPACING), undefined);
  assert.equal(placeTitle(upright, [0, 0], SIZE, SPACING), undefined);
});

test('길이가 없는 화살표에는 자리를 정하지 않는다', () => {
  assert.equal(placeTitle([[1, 1], [1, 1]], [1, 0], SIZE, SPACING), undefined);
});

test('화살표가 어느 각도로 서 있고 방향이 어느 쪽이든 제목은 화살표에 닿지 않고 바깥쪽에 있다', () => {
  for (let angle = 0; angle < 360; angle += 15) {
    for (let turn = 0; turn < 360; turn += 15) {
      const [dx, dy] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
      const arrow: readonly [ScreenPoint, ScreenPoint] = [[-dx * 2, -dy * 2], [dx * 2, dy * 2]];
      const away: ScreenPoint = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
      const spot = placeTitle(arrow, away, SIZE, SPACING);
      if (spot === undefined) continue;
      const label = `화살표 ${angle}도, 방향 ${turn}도`;
      assert.equal(boxTouchesSegment(spot.box, arrow, SPACING.clearance - 1e-9), false, `${label} 에서 화살표에 닿는다`);
      const middle: ScreenPoint = [(spot.box.minX + spot.box.maxX) / 2, (spot.box.minY + spot.box.maxY) / 2];
      const side = -dy * middle[0] + dx * middle[1];
      assert.ok(side * (-dy * away[0] + dx * away[1]) > 0, `${label} 에서 제목이 반대쪽에 있다`);
    }
  }
});

test('제목 상자가 화살표를 가로지르면 화살표에 닿는다', () => {
  assert.equal(boxTouchesSegment({ minX: -1, minY: -1, maxX: 1, maxY: 1 }, [[-3, 0], [3, 0]], 0), true);
});

test('제목 상자 안에 화살표의 한쪽 끝이 들어 있어도 닿는다', () => {
  assert.equal(boxTouchesSegment({ minX: -1, minY: -1, maxX: 1, maxY: 1 }, [[0, 0], [5, 5]], 0), true);
});

test('상자와 선분은 여백 안쪽으로 가까우면 닿고 그 너머는 닿지 않는다', () => {
  const box = { minX: 0, minY: 0, maxX: 2, maxY: 1 };

  assert.equal(boxTouchesSegment(box, [[-0.19, -3], [-0.19, 3]], 0.2), true);
  assert.equal(boxTouchesSegment(box, [[-0.21, -3], [-0.21, 3]], 0.2), false);
});

test('두 상자는 여백 안쪽으로 가까우면 겹치고 그 너머는 겹치지 않는다', () => {
  const a = { minX: 0, minY: 0, maxX: 2, maxY: 1 };

  assert.equal(boxesOverlap(a, { minX: 2.1, minY: 0, maxX: 4, maxY: 1 }, 0.2), true);
  assert.equal(boxesOverlap(a, { minX: 2.3, minY: 0, maxX: 4, maxY: 1 }, 0.2), false);
  assert.equal(boxesOverlap(a, { minX: 0.5, minY: 0.5, maxX: 1, maxY: 2 }, 0), true);
});

test('상자는 반지름 안에 든 블록의 중심과 닿고 그 너머는 닿지 않는다', () => {
  const box = { minX: 0, minY: 0, maxX: 2, maxY: 1 };

  assert.equal(boxTouchesDisc(box, { center: [1, 0.5], radius: 0.1 }), true);
  assert.equal(boxTouchesDisc(box, { center: [2.4, 0.5], radius: 0.5 }), true);
  assert.equal(boxTouchesDisc(box, { center: [2.6, 0.5], radius: 0.5 }), false);
  assert.equal(boxTouchesDisc(box, { center: [2.5, 1.5], radius: 0.5 }), false);
});

test('여유가 없는 자리는 지나쳐 더 바깥에서 비어 있는 자리를 찾는다', () => {
  const near = placeTitle(upright, [1, 0], SIZE, SPACING)!;
  const spot = placeTitle(upright, [1, 0], SIZE, SPACING, (box) => box.minX > near.box.minX + 0.5)!;

  assert.ok(spot.box.minX > near.box.minX + 0.5);
});

test('닿는 거리 안에 비어 있는 자리가 없으면 자리를 정하지 않는다', () => {
  assert.equal(placeTitle(upright, [1, 0], SIZE, SPACING, () => false), undefined);
});
