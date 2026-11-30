import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace } from 'three';

import { PILL_HEIGHT } from './pill-spot.ts';
import { THEME_COLORS } from './palette.ts';
import type { Theme } from './palette.ts';
import { FONT_FAMILY } from './text-canvas.ts';

/** The badge is drawn this many times larger than the sizes below, so its text stays sharp when enlarged. */
const SCALE = 3;
const HEIGHT = 64;
const FONT_SIZE = 37;
const PADDING = 28;
const BORDER = 1.4;

export type Pill = {
  readonly sprite: Sprite;
  /** World width of the sprite at a world height of `PILL_HEIGHT`. */
  readonly width: number;
};

/** A rounded badge of `text` on a semi-transparent fill with a thin border, which turns to face the camera. */
export function buildPill(text: string, theme: Theme): Pill {
  const { label, axes } = THEME_COLORS[theme];
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (context !== null) {
    context.font = `600 ${FONT_SIZE * SCALE}px ${FONT_FAMILY}`;
    const width = Math.ceil(context.measureText(text).width / SCALE + PADDING * 2);
    canvas.width = width * SCALE;
    canvas.height = HEIGHT * SCALE;
    context.scale(SCALE, SCALE);
    context.beginPath();
    context.roundRect(BORDER, BORDER, width - BORDER * 2, HEIGHT - BORDER * 2, HEIGHT / 2);
    context.fillStyle = axes.pill.fill;
    context.fill();
    context.lineWidth = BORDER;
    context.strokeStyle = axes.pill.border;
    context.stroke();
    context.font = `600 ${FONT_SIZE}px ${FONT_FAMILY}`;
    context.fillStyle = label;
    context.textBaseline = 'middle';
    context.fillText(text, PADDING, HEIGHT / 2 + 1);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  const sprite = new Sprite(new SpriteMaterial({ map: texture, transparent: true, toneMapped: false, depthWrite: false, depthTest: false }));
  sprite.renderOrder = 10;
  const width = canvas.height === 0 ? PILL_HEIGHT : (PILL_HEIGHT * canvas.width) / canvas.height;
  sprite.scale.set(width, PILL_HEIGHT, 1);
  return { sprite, width };
}
