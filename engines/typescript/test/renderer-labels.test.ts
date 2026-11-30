import assert from 'node:assert/strict';
import { test } from 'node:test';

import { anchorOf, labelSpan } from '../src/renderer/labels.ts';

test('오른쪽으로 자라는 글은 앞 끝을, 왼쪽으로 자라는 글은 뒤 끝을 자리에 둔다', () => {
  assert.deepEqual(anchorOf([1, 0, 0]), { center: [0, 0.5], rotation: 0 });
  assert.deepEqual(anchorOf([-1, 0, 0]), { center: [1, 0.5], rotation: 0 });
});

test('위로 자라는 글은 기울이고 낮은 끝을 자리에 둔다', () => {
  const { center, rotation } = anchorOf([0, 1, 0]);
  assert.deepEqual(center, [0, 0.5]);
  assert.ok(rotation > 0.5 && rotation < 1.1);
});

test('글이 덮는 범위는 자리에서 자라는 쪽으로 글의 너비만큼 뻗는다', () => {
  const [from, to] = labelSpan([2, 0, 0], [-1, 0, 0], 3);
  assert.deepEqual(from, [2, 0, 0]);
  assert.deepEqual(to, [-1, 0, 0]);
});

test('기울인 글이 덮는 범위는 위쪽 오른쪽으로 뻗는다', () => {
  const [, to] = labelSpan([0, 1, 0], [0, 1, 0], 2);
  assert.ok(to[0] > 0 && to[1] > 1);
});
