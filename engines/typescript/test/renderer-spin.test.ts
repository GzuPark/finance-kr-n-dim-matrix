import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MAX_FRAME_SECONDS, frameSeconds } from '../src/renderer/spin.ts';

test('돌기 시작한 첫 프레임은 돌지 않는다', () => {
  assert.equal(frameSeconds(undefined, 5000), 0);
});

test('프레임 사이에 흐른 시간을 초로 준다', () => {
  assert.equal(frameSeconds(1000, 1025), 0.025);
});

test('탭이 숨었다 돌아온 긴 공백은 한 프레임의 상한까지만 센다', () => {
  assert.equal(frameSeconds(1000, 61_000), MAX_FRAME_SECONDS);
});
