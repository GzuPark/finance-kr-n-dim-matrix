import type { CubeTone } from '../view/index.ts';

/** Colour-blind-safe hues, one per cell state. The lightness differs too, so the tones also read apart in grey. */
export const TONE_COLOR: Record<CubeTone, number> = {
  value: 0x56b4e9,
  exempt: 0x009e73,
  deferred: 0xe69f00,
  allowed: 0x9aa5b1,
  pending: 0xcc79a7,
};

export const BACKGROUND = 0x11151c;
export const BACKGROUND_TOP = '#16213a';
export const BACKGROUND_BOTTOM = '#05070b';
export const BACKGROUND_GLOW = 'rgba(70, 100, 190, 0.28)';
export const LABEL_COLOR = '#e8edf3';
