import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CLICK_SLOP, isClick } from '../src/renderer/pick.ts';

const at = (x: number, y: number, pointerId = 1) => ({ pointerId, x, y });

test('같은 자리에서 눌렀다 떼면 누름이다', () => {
  assert.equal(isClick(at(10, 20), at(10, 20)), true);
});

test('조금 흔들려도 누름이다', () => {
  assert.equal(isClick(at(10, 20), at(11, 22)), true);
});

test('여러 픽셀 끌었으면 누름이 아니다', () => {
  assert.equal(isClick(at(10, 20), at(10 + CLICK_SLOP * 2, 20)), false);
});

test('거리가 딱 한계이면 누름이 아니다', () => {
  assert.equal(isClick(at(0, 0), at(CLICK_SLOP, 0)), false);
});

test('가로세로로 나뉜 거리가 아니라 대각선 거리로 잰다', () => {
  assert.equal(isClick(at(0, 0), at(CLICK_SLOP * 0.8, CLICK_SLOP * 0.8)), false);
});

test('다른 포인터가 뗐으면 누름이 아니다', () => {
  assert.equal(isClick(at(10, 20, 1), at(10, 20, 2)), false);
});
