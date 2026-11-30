import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bracketBars, cornerPoint } from '../src/renderer/bracket.ts';
import type { Corner } from '../src/renderer/corner.ts';
import type { CubeFrame } from '../src/view/index.ts';

const BOX: CubeFrame = { min: [-1, -2, -3], max: [2, 3, 4] };
const CORNERS: readonly Corner[] = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z): Corner => [x as -1 | 1, y as -1 | 1, z as -1 | 1])));

test('꼭짓점은 부호가 양이면 상자의 큰 쪽, 음이면 작은 쪽 좌표이다', () => {
  assert.deepEqual(cornerPoint(BOX, [-1, -1, 1]), [-1, -2, 4]);
  assert.deepEqual(cornerPoint(BOX, [1, 1, -1]), [2, 3, -3]);
});

test('세 막대는 모두 고른 꼭짓점에서 시작한다', () => {
  for (const corner of CORNERS) {
    for (const { from } of bracketBars(BOX, corner)) assert.deepEqual(from, cornerPoint(BOX, corner), corner.join());
  }
});

test('막대는 계좌, 상품, 항목의 차례로 자기 축을 따라 반대쪽 끝까지 뻗는다', () => {
  const [account, product, metric] = bracketBars(BOX, [-1, -1, 1]);

  assert.deepEqual(account.to, [2, -2, 4]);
  assert.deepEqual(product.to, [-1, 3, 4]);
  assert.deepEqual(metric.to, [-1, -2, -3]);
});

test('막대의 길이는 상자의 그 축의 크기이고 다른 축으로는 움직이지 않는다', () => {
  const size = [3, 5, 7];

  for (const corner of CORNERS) {
    bracketBars(BOX, corner).forEach(({ from, to }, axis) => {
      assert.equal(Math.abs(to[axis]! - from[axis]!), size[axis]);
      for (const other of [0, 1, 2].filter((index) => index !== axis)) assert.equal(to[other], from[other]);
    });
  }
});

test('막대의 방향은 꼭짓점이 어느 쪽에 있든 상자 안쪽이다', () => {
  for (const corner of CORNERS) {
    bracketBars(BOX, corner).forEach(({ from, to }, axis) => {
      assert.equal(Math.sign(to[axis]! - from[axis]!), -corner[axis]!);
    });
  }
});
