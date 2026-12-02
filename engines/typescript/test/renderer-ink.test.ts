import assert from 'node:assert/strict';
import { test } from 'node:test';

import { LETTERING_HALO, TONE_COLOR, TONE_INK } from '../src/renderer/palette.ts';
import type { CubeTone } from '../src/view/index.ts';

const luminance = (hex: number): number => {
  const channel = (shift: number) => {
    const value = ((hex >> shift) & 0xff) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
};
const contrast = (a: number, b: number): number => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
const hexOf = (css: string): number => Number.parseInt(css.slice(1), 16);

for (const tone of Object.keys(TONE_COLOR) as CubeTone[]) {
  test(`${tone} 칸의 글자는 칸의 색 위에서 또렷하고 다른 쪽 글자색보다 낫다`, () => {
    const own = contrast(hexOf(TONE_INK[tone]), TONE_COLOR[tone]);
    assert.ok(own >= 4.5, `대비 ${own}`);
    const other = contrast(hexOf(TONE_INK[tone] === '#0d1520' ? '#ffffff' : '#0d1520'), TONE_COLOR[tone]);
    assert.ok(own >= other);
  });
}

for (const tone of Object.keys(TONE_COLOR) as CubeTone[]) {
  test(`${tone} 칸의 글자는 둘레의 밝은 테두리 위에서 빛과 상관없이 또렷하다`, () => {
    const ratio = contrast(hexOf(TONE_INK[tone]), hexOf(LETTERING_HALO));
    assert.ok(ratio >= 4.5, `대비 ${ratio}`);
  });
}
