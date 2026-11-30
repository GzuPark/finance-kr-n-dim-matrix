import { CanvasTexture, Color, SRGBColorSpace } from 'three';

import { THEME_COLORS } from './palette.ts';
import type { Theme } from './palette.ts';

const SIZE = 512;

/** A vertical fade with a faint glow behind the cube. Drawn once, so it costs nothing per frame. */
export function backgroundOf(theme: Theme): CanvasTexture | Color {
  const colors = THEME_COLORS[theme].background;
  const context = document.createElement('canvas').getContext('2d');
  if (context === null) return new Color(colors.flat);
  const canvas = context.canvas;
  canvas.width = SIZE;
  canvas.height = SIZE;
  const fade = context.createLinearGradient(0, 0, 0, SIZE);
  fade.addColorStop(0, colors.top);
  fade.addColorStop(1, colors.bottom);
  context.fillStyle = fade;
  context.fillRect(0, 0, SIZE, SIZE);
  const glow = context.createRadialGradient(SIZE / 2, SIZE * 0.52, 0, SIZE / 2, SIZE * 0.52, SIZE * 0.55);
  glow.addColorStop(0, colors.glow);
  glow.addColorStop(1, colors.glowEdge);
  context.fillStyle = glow;
  context.fillRect(0, 0, SIZE, SIZE);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
