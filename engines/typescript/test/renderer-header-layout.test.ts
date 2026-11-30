import assert from 'node:assert/strict';
import { test } from 'node:test';

import { layoutHeaders, SLANT } from '../src/renderer/header-layout.ts';

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const LEFT = [-1, 0] as const;
const UP = [0, 1] as const;
const DOWN = [0, -1] as const;

test('행의 이름은 오른쪽 끝이 면의 가장자리 가까이에 오고 왼쪽으로 자란다', () => {
  const [row] = layoutHeaders([{ width: 2, height: 0.3, at: [-4, 1], away: LEFT }]).items;
  assert.deepEqual(row?.anchor, [1, 0.5]);
  assert.equal(row?.angle, 0);
  assert.ok(near(row?.box.maxX ?? NaN, -4 + 0.45));
  assert.ok(near(row?.box.minX ?? NaN, -4 + 0.45 - 2));
  assert.ok(near(((row?.box.minY ?? NaN) + (row?.box.maxY ?? NaN)) / 2, 1));
});

test('열의 이름이 이웃과 겹치지 않으면 가로로 칸 위에 가운데를 맞춰 적는다', () => {
  const { items } = layoutHeaders([
    { width: 0.6, height: 0.3, at: [0, 5], away: UP },
    { width: 0.7, height: 0.3, at: [1, 5], away: UP },
  ]);
  assert.ok(items.every(({ angle }) => angle === 0));
  const first = items[0]!;
  assert.ok(near((first.box.minX + first.box.maxX) / 2, 0));
  assert.ok(near(first.box.minY, 5 - 0.45));
});

test('이웃과 겹칠 만큼 긴 열의 이름이 하나라도 있으면 모든 열의 이름을 45도로 기울인다', () => {
  const { items } = layoutHeaders([
    { width: 0.4, height: 0.3, at: [0, 5], away: UP },
    { width: 1.8, height: 0.3, at: [1, 5], away: UP },
  ]);
  assert.ok(items.every(({ angle }) => near(angle, SLANT)));
  assert.ok(near(SLANT, Math.PI / 4));
  const long = items[1]!;
  assert.deepEqual(long.anchor, [0, 0.5]);
  assert.ok(long.box.maxX - 1 > 1.8 * Math.cos(SLANT) - 0.2, '글자는 오른쪽 위로 뻗는다');
});

test('아래에 붙는 열의 이름은 오른쪽 아래로 기울어 내려간다', () => {
  const { items } = layoutHeaders([{ width: 1.8, height: 0.3, at: [0, -5], away: DOWN }]);
  assert.ok(near(items[0]?.angle ?? NaN, -SLANT));
  assert.ok((items[0]?.box.minY ?? 0) < -5.5);
});

test('이름이 차지하는 범위는 모든 이름의 상자를 덮는다', () => {
  const { items, bounds } = layoutHeaders([
    { width: 2, height: 0.3, at: [-4, 1], away: LEFT },
    { width: 0.6, height: 0.3, at: [0, 5], away: UP },
  ]);
  assert.ok(bounds);
  for (const { box } of items) {
    assert.ok(bounds.minX <= box.minX && bounds.maxX >= box.maxX && bounds.minY <= box.minY && bounds.maxY >= box.maxY);
  }
});

test('이름이 없으면 범위도 없다', () => {
  assert.equal(layoutHeaders([]).bounds, undefined);
});
