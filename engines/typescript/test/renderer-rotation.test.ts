import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mayRotate } from '../src/renderer/rotation.ts';

test('정면에서 잠겨 있으면 끌어도 돌지 않는다', () => {
  assert.equal(mayRotate('front', true), false);
});

test('정면이어도 잠금을 풀면 돈다', () => {
  assert.equal(mayRotate('front', false), true);
});

test('정면이 아니면 잠겨 있어도 돈다', () => {
  assert.equal(mayRotate('full', true), true);
  assert.equal(mayRotate('slice', true), true);
});

test('보기가 아직 없으면 돈다', () => {
  assert.equal(mayRotate(undefined, true), true);
});
