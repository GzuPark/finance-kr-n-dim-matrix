import assert from 'node:assert/strict';
import { test } from 'node:test';

import { THEME_COLORS, appearanceOf } from '../src/renderer/palette.ts';
import type { Appearance } from '../src/renderer/index.ts';

const lightness = (css: string): number => {
  const hex = css.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((start) => parseInt(hex.slice(start, start + 2), 16));
  return (0.2126 * r! + 0.7152 * g! + 0.0722 * b!) / 255;
};

test('아무것도 고르지 않으면 어두운 테마에 투명한 배경이다', () => {
  assert.deepEqual(appearanceOf(undefined), { theme: 'dark', background: 'transparent' });
  assert.deepEqual(appearanceOf({}), { theme: 'dark', background: 'transparent' });
});

test('고른 것만 바뀌고 나머지는 기본을 쓴다', () => {
  assert.deepEqual(appearanceOf({ theme: 'light' }), { theme: 'light', background: 'transparent' });
  assert.deepEqual(appearanceOf({ background: 'filled' }), { theme: 'dark', background: 'filled' });
});

test('두 가지를 모두 고르면 그대로 쓴다', () => {
  const chosen: Appearance = { theme: 'light', background: 'filled' };
  assert.deepEqual(appearanceOf(chosen), chosen);
});

test('어두운 테마의 글자는 배경보다 밝고 밝은 테마의 글자는 배경보다 어둡다', () => {
  assert.ok(lightness(THEME_COLORS.dark.label) > lightness(THEME_COLORS.dark.background.top) + 0.5);
  assert.ok(lightness(THEME_COLORS.light.label) < lightness(THEME_COLORS.light.background.top) - 0.5);
  assert.ok(lightness(THEME_COLORS.light.label) < lightness(THEME_COLORS.light.background.bottom) - 0.5);
});

for (const theme of ['dark', 'light'] as const) {
  test(`${theme} 테마의 틀은 막대의 가장 옅은 곳보다 옅다`, () => {
    const { frame, bar } = THEME_COLORS[theme].axes;

    assert.ok(frame.opacity < bar.far);
    assert.ok(bar.far < bar.near);
  });

  test(`${theme} 테마의 틀은 블록의 윤곽처럼 눈에 띄지 않을 만큼 옅다`, () => {
    assert.ok(THEME_COLORS[theme].axes.frame.opacity <= 0.12);
  });

  test(`${theme} 테마의 글자색은 순백도 순흑도 아니다`, () => {
    assert.ok(!['#ffffff', '#000000'].includes(THEME_COLORS[theme].label.toLowerCase()));
  });
}
