import assert from 'node:assert/strict';
import { test } from 'node:test';

import { anchorOf, labelSpan } from '../src/renderer/labels.ts';

test('화면에서 오른쪽으로 자라는 글은 앞 끝을, 왼쪽으로 자라는 글은 뒤 끝을 자리에 둔다', () => {
  assert.deepEqual(anchorOf([0, 0], [1, 0], false), { center: [0, 0.5], rotation: 0 });
  assert.deepEqual(anchorOf([0, 0], [-1, 0], false), { center: [1, 0.5], rotation: 0 });
});

test('화면에서 위로 자라는 기울인 글은 낮은 끝을, 아래로 자라는 글은 높은 끝을 자리에 둔다', () => {
  const up = anchorOf([0, 0], [0, 1], true);
  assert.deepEqual(up.center, [0, 0.5]);
  assert.ok(up.rotation > 0.5 && up.rotation < 1.1);
  assert.deepEqual(anchorOf([0, 0], [0, -1], true).center, [1, 0.5]);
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
