import assert from 'node:assert/strict';
import { test } from 'node:test';

import { boxesOverlap, boxOf, boxTouchesDisc, outwardOf, pillAnchor, placePill } from '../src/renderer/pill-spot.ts';
import type { ScreenBox } from '../src/renderer/pill-spot.ts';
import type { ScreenPoint } from '../src/renderer/overlap.ts';

const SIZE = { width: 2, height: 0.6 };
const SPACING = { gap: 0.2, push: 1.2 };
const END: ScreenPoint = [0, 0];

const centreOf = ({ minX, minY, maxX, maxY }: ScreenBox): ScreenPoint => [(minX + maxX) / 2, (minY + maxY) / 2];
const width = ({ minX, maxX }: ScreenBox) => maxX - minX;

/** 끝에서 `direction` 반대로 `length`만큼 뻗은 막대의 한 점이라도 상자 안에 드는지. */
function barInside(box: ScreenBox, direction: ScreenPoint, length = 5): boolean {
  for (let step = 0; step <= 200; step += 1) {
    const x = END[0] - (direction[0] * length * step) / 200;
    const y = END[1] - (direction[1] * length * step) / 200;
    if (x >= box.minX && x <= box.maxX && y >= box.minY && y <= box.maxY) return true;
  }
  return false;
}

test('오른쪽으로 뻗는 막대의 배지는 끝에서 간격만큼 떨어져 시작하고 막대의 높이에 가운데가 맞는다', () => {
  const spot = placePill(END, [1, 0], SIZE, SPACING)!;

  assert.ok(Math.abs(spot.box.minX - SPACING.gap) < 1e-9);
  assert.ok(Math.abs(centreOf(spot.box)[1]) < 1e-9);
  assert.deepEqual(spot.center, [0, 0.5]);
});

test('왼쪽으로 뻗는 막대의 배지는 끝에서 간격만큼 떨어져 끝난다', () => {
  const spot = placePill(END, [-1, 0], SIZE, SPACING)!;

  assert.ok(Math.abs(spot.box.maxX + SPACING.gap) < 1e-9);
});

test('위로 뻗는 막대의 배지는 끝 위로 간격을 두고 놓이고 가로로 가운데가 맞는다', () => {
  const spot = placePill(END, [0, 1], SIZE, SPACING)!;

  assert.ok(Math.abs(spot.box.minY - SPACING.gap) < 1e-9);
  assert.ok(Math.abs(centreOf(spot.box)[0]) < 1e-9);
});

test('비스듬히 뻗는 막대의 배지는 가까운 모서리를 잡아 긴 글이 막대 위에 눕지 않는다', () => {
  const spot = placePill(END, [Math.SQRT1_2, Math.SQRT1_2], SIZE, SPACING)!;

  assert.deepEqual(spot.center, [0, 0]);
  assert.ok(spot.box.minX > 0 && spot.box.minY > 0);
});

test('어느 각도에서도 배지는 막대를 가리지 않고 막대의 끝 너머에 놓인다', () => {
  for (let angle = 0; angle < 360; angle += 5) {
    const direction: ScreenPoint = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
    const spot = placePill(END, direction, SIZE, SPACING)!;
    const middle = centreOf(spot.box);

    assert.equal(barInside(spot.box, direction), false, `${angle}도 에서 막대가 배지에 들어간다`);
    assert.ok(middle[0] * direction[0] + middle[1] * direction[1] > 0, `${angle}도 에서 배지가 끝의 반대쪽에 있다`);
  }
});

test('첫 자리가 막히면 배지는 막대를 따라 더 바깥으로 밀려난다', () => {
  const first = placePill(END, [1, 0], SIZE, SPACING)!;
  const spot = placePill(END, [1, 0], SIZE, SPACING, (box) => box.minX < first.box.minX + 0.5)!;

  assert.ok(spot.box.minX >= first.box.minX + 0.5);
  assert.ok(Math.abs(centreOf(spot.box)[1]) < 1e-9, '막대를 따라 밀려날 뿐 옆으로 비껴나지 않는다');
  assert.ok(Math.abs(width(spot.box) - width(first.box)) < 1e-9);
});

test('배지는 밀어내는 한도보다 더 멀리 밀려나지 않는다', () => {
  const first = placePill(END, [1, 0], SIZE, SPACING)!;
  const furthest = placePill(END, [1, 0], SIZE, SPACING, (box) => box.minX < first.box.minX + SPACING.push - 1e-6);

  assert.ok(furthest !== undefined && furthest.box.minX <= first.box.minX + SPACING.push + 1e-9);
  assert.equal(placePill(END, [1, 0], SIZE, SPACING, (box) => box.minX < first.box.minX + SPACING.push + 0.01), undefined);
});

test('한도 안에 빈 자리가 없으면 배지는 숨는다', () => {
  assert.equal(placePill(END, [1, 0], SIZE, SPACING, () => true), undefined);
});

test('방향에 길이가 없으면 배지를 놓지 않는다', () => {
  assert.equal(placePill(END, [0, 0], SIZE, SPACING), undefined);
});

test('배지는 막대가 화면에서 뻗는 쪽으로 바깥에 놓인다', () => {
  assert.deepEqual(outwardOf([0, 0], [3, 0], [1, 1], 0.5), [1, 0]);
  const [x, y] = outwardOf([0, 0], [-3, 4], [1, 1], 0.5)!;

  assert.ok(Math.abs(x + 0.6) < 1e-9 && Math.abs(y - 0.8) < 1e-9);
});

test('막대가 틀의 가운데 쪽으로 뻗어 끝나면 배지는 틀의 가운데에서 멀어지는 쪽에 놓인다', () => {
  const [x, y] = outwardOf([0, 0], [3, 0], [10, 0], 0.5)!;

  assert.ok(Math.abs(x + 1) < 1e-9 && Math.abs(y) < 1e-9);
});

test('막대가 화면에서 점처럼 보이면 틀의 가운데에서 멀어지는 쪽에 놓인다', () => {
  const [x, y] = outwardOf([0, 0], [0.1, 0], [-2, 0], 0.5)!;

  assert.ok(Math.abs(x - 1) < 1e-9 && Math.abs(y) < 1e-9);
});

test('점처럼 보이는 막대가 틀의 가운데와도 겹치면 방향이 없다', () => {
  assert.equal(outwardOf([0, 0], [0.1, 0], [0.1, 0], 0.5), undefined);
});

test('거의 가로로 뻗는 쪽에는 가까운 가로 끝을 자리에 두고 세로로 가운데를 맞춘다', () => {
  assert.deepEqual(pillAnchor([1, 0.2]), [0, 0.5]);
  assert.deepEqual(pillAnchor([-1, -0.2]), [1, 0.5]);
});

test('거의 세로로 뻗는 쪽에는 가까운 세로 끝을 자리에 두고 가로로 가운데를 맞춘다', () => {
  assert.deepEqual(pillAnchor([0.2, 1]), [0.5, 0]);
  assert.deepEqual(pillAnchor([-0.2, -1]), [0.5, 1]);
});

test('비스듬히 뻗는 쪽에는 가까운 모서리를 자리에 둔다', () => {
  assert.deepEqual(pillAnchor([1, 1]), [0, 0]);
  assert.deepEqual(pillAnchor([-1, 0.8]), [1, 0]);
  assert.deepEqual(pillAnchor([1, -1]), [0, 1]);
});

test('상자는 자리에서 앵커의 반대쪽으로 자란다', () => {
  const size = { width: 2, height: 0.5 };

  assert.deepEqual(boxOf([1, 1], [0, 0.5], size), { minX: 1, minY: 0.75, maxX: 3, maxY: 1.25 });
  assert.deepEqual(boxOf([1, 1], [0.5, 1], size), { minX: 0, minY: 0.5, maxX: 2, maxY: 1 });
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
