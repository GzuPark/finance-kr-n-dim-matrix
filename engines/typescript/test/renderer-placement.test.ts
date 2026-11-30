import assert from 'node:assert/strict';
import { test } from 'node:test';

import { chooseEdge } from '../src/renderer/placement.ts';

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
