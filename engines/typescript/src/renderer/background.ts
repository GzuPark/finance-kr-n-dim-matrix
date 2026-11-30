import { CanvasTexture, Color, SRGBColorSpace } from 'three';

import { BACKGROUND, BACKGROUND_GLOW, BACKGROUND_TOP, BACKGROUND_BOTTOM } from './palette.ts';

const SIZE = 512;

/** A deep vertical fade with a faint glow behind the cube. Drawn once, so it costs nothing per frame. */
export function backgroundOf(): CanvasTexture | Color {
  const context = document.createElement('canvas').getContext('2d');
  if (context === null) return new Color(BACKGROUND);
  const canvas = context.canvas;
  canvas.width = SIZE;
  canvas.height = SIZE;
  const fade = context.createLinearGradient(0, 0, 0, SIZE);
  fade.addColorStop(0, BACKGROUND_TOP);
  fade.addColorStop(1, BACKGROUND_BOTTOM);
  context.fillStyle = fade;
  context.fillRect(0, 0, SIZE, SIZE);
  const glow = context.createRadialGradient(SIZE / 2, SIZE * 0.52, 0, SIZE / 2, SIZE * 0.52, SIZE * 0.55);
  glow.addColorStop(0, BACKGROUND_GLOW);
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  context.fillStyle = glow;
  context.fillRect(0, 0, SIZE, SIZE);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
