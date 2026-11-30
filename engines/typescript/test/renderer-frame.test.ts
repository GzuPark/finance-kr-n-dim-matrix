import assert from 'node:assert/strict';
import { test } from 'node:test';

import { frameEdges } from '../src/renderer/frame.ts';
import type { CubeFrame, Point } from '../src/view/index.ts';

const BOX: CubeFrame = { min: [-1, -2, -3], max: [2, 3, 4] };
const key = (point: Point) => point.join();

test('틀은 상자의 열두 모서리를 그린다', () => {
  assert.equal(frameEdges(BOX).length, 12);
});

test('모서리마다 한 축과 나란하고 축마다 네 개씩이다', () => {
  const along = frameEdges(BOX).map(([from, to]) => [0, 1, 2].filter((axis) => from[axis] !== to[axis]));

  assert.ok(along.every((axes) => axes.length === 1));
  for (const axis of [0, 1, 2]) assert.equal(along.filter(([own]) => own === axis).length, 4);
});

test('모서리의 길이는 상자의 그 축의 크기와 같다', () => {
  const size = [3, 5, 7];

  for (const [from, to] of frameEdges(BOX)) {
    const axis = [0, 1, 2].find((own) => from[own] !== to[own])!;
    assert.equal(Math.abs(to[axis]! - from[axis]!), size[axis]);
  }
});

test('모서리의 끝은 모두 상자의 꼭짓점이고 꼭짓점마다 세 모서리가 만난다', () => {
  const corners = new Set([-1, 2].flatMap((x) => [-2, 3].flatMap((y) => [-3, 4].map((z) => key([x, y, z])))));
  const ends = frameEdges(BOX).flatMap(([from, to]) => [key(from), key(to)]);

  assert.ok(ends.every((end) => corners.has(end)));
  for (const corner of corners) assert.equal(ends.filter((end) => end === corner).length, 3, corner);
});

test('같은 모서리를 두 번 그리지 않는다', () => {
  const edges = frameEdges(BOX).map(([from, to]) => [key(from), key(to)].sort().join('|'));

  assert.equal(new Set(edges).size, 12);
});
