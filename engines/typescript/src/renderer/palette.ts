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
export const FRAME_COLOR = 0xffffff;
export const FRAME_OPACITY = 0.18;
export const LABEL_COLOR = '#e8edf3';
