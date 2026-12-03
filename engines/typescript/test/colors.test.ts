import assert from 'node:assert/strict';
import { test } from 'node:test';

import { colors } from '../src/index.ts';

const HEX = /^#[0-9a-f]{6}$/;

test('색은 칸의 상태마다 CSS 색 하나를 준다', () => {
  const { tones } = colors();

  assert.deepEqual(Object.keys(tones).sort(), ['allowed', 'deferred', 'exempt', 'pending', 'value']);
  for (const colour of Object.values(tones)) assert.match(colour, HEX);
});

test('상태의 색은 테마와 상관없이 같다', () => {
  assert.deepEqual(colors('light').tones, colors('dark').tones);
});

test('고른 칸의 색은 테마마다 다르고, 테마를 주지 않으면 어두운 테마의 것이다', () => {
  assert.match(colors('light').selected, HEX);
  assert.notEqual(colors('light').selected, colors('dark').selected);
  assert.equal(colors().selected, colors('dark').selected);
});

test('테마가 null 이면 어두운 테마의 색이다', () => {
  assert.deepEqual(colors(null), colors('dark'));
});
