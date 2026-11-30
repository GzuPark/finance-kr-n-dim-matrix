import assert from 'node:assert/strict';
import { test } from 'node:test';

import { choosePlace } from '../src/renderer/placement.ts';

const only = (...free: number[]) => (index: number) => free.includes(index);

test('자리가 모두 비어 있으면 가장 먼저 쓸 자리를 고른다', () => {
  assert.equal(choosePlace(4, () => true, undefined), 0);
});

test('앞 자리가 막히면 비어 있는 첫 자리를 고른다', () => {
  assert.equal(choosePlace(4, only(2, 3), undefined), 2);
});

test('앞서 쓴 자리가 아직 비어 있으면 더 먼저 쓸 자리가 비어도 그 자리를 지킨다', () => {
  assert.equal(choosePlace(4, only(0, 1, 2, 3), 2), 2);
});

test('앞서 쓴 자리가 막히면 처음 차례대로 비어 있는 첫 자리를 고른다', () => {
  assert.equal(choosePlace(4, only(0, 3), 2), 0);
});

test('비어 있는 자리가 없으면 고르지 않는다', () => {
  assert.equal(choosePlace(4, () => false, 1), undefined);
});

test('자리가 없으면 고르지 않는다', () => {
  assert.equal(choosePlace(0, () => true, undefined), undefined);
});

test('자리를 물을 때 앞서 쓴 자리를 한 번만 묻고 막힌 뒤에는 차례대로 묻는다', () => {
  const asked: number[] = [];
  choosePlace(3, (index) => {
    asked.push(index);
    return false;
  }, 1);
  assert.deepEqual(asked, [1, 0, 2]);
});
