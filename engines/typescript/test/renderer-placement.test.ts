import assert from 'node:assert/strict';
import { test } from 'node:test';

import { chooseEdge, showFootprints } from '../src/renderer/placement.ts';

test('모서리마다 보이는 이름이 같으면 첫 모서리를 고른다', () => {
  assert.equal(chooseEdge([3, 3, 3], undefined), 0);
});

test('가장 많이 보이는 모서리가 여럿이면 가장 앞선 것을 고른다', () => {
  assert.equal(chooseEdge([1, 4, 4, 2], undefined), 1);
});

test('앞서 쓴 모서리와 비긴 모서리가 있으면 앞서 쓴 모서리를 지킨다', () => {
  assert.equal(chooseEdge([3, 3, 3], 2), 2);
});

test('앞서 쓴 모서리가 홀로 가장 많으면 그대로 지킨다', () => {
  assert.equal(chooseEdge([1, 2, 5], 2), 2);
});

test('다른 모서리가 앞서 쓴 모서리보다 더 많이 보이면 옮긴다', () => {
  assert.equal(chooseEdge([2, 3, 1], 2), 1);
});

test('앞서 쓴 모서리보다 많은 모서리가 여럿이면 가장 많은 것 가운데 앞선 것으로 옮긴다', () => {
  assert.equal(chooseEdge([4, 1, 4, 2], 3), 0);
});

test('모서리가 하나뿐이면 그 모서리를 고른다', () => {
  assert.equal(chooseEdge([0], undefined), 0);
  assert.equal(chooseEdge([0], 0), 0);
});

type Mutable = { segment: [[number, number], [number, number]]; halfThickness: number };
const foot = (x: number): Mutable => ({
  segment: [
    [x, 0],
    [x + 1, 0],
  ],
  halfThickness: 0.1,
});

test('자리가 막힌 이름은 숨기고 나머지는 보인다', () => {
  const shown: boolean[] = [];
  showFootprints([foot(0), undefined, foot(10)], 1, shown);
  assert.deepEqual(shown, [true, false, true]);
});

test('같은 줄에서 앞의 이름과 겹치는 이름은 숨기고 앞의 이름은 보인다', () => {
  const shown: boolean[] = [];
  showFootprints([foot(0), foot(0.5), foot(5)], 1, shown);
  assert.deepEqual(shown, [true, false, true]);
});

test('숨긴 이름과는 겹쳐도 상관없다', () => {
  const shown: boolean[] = [];
  showFootprints([foot(0), foot(0.5), foot(1.5)], 1, shown);
  assert.deepEqual(shown, [true, false, true]);
});

test('앞서 부른 결과가 다음에 부를 때 남지 않는다', () => {
  const shown: boolean[] = [];
  showFootprints([foot(0), foot(0.5)], 1, shown);
  showFootprints([foot(0), foot(9)], 1, shown);
  assert.deepEqual(shown, [true, true]);
});

test('같은 자리 객체를 다시 쓰는 되돌림에서도 다른 이름의 위치가 섞이지 않는다', () => {
  const first = foot(0);
  const second = foot(0);
  const shown: boolean[] = [];
  showFootprints([first, second], 1, shown);
  assert.deepEqual(shown, [true, false]);
  second.segment[0][0] = 20;
  second.segment[1][0] = 21;
  showFootprints([first, second], 1, shown);
  assert.deepEqual(shown, [true, true]);
});
