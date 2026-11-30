import { CanvasTexture, Group, Sprite, SpriteMaterial, SRGBColorSpace } from 'three';

import type { CubeLabel, Point } from '../view/index.ts';
import { LABEL_COLOR } from './palette.ts';

/** World height of the label sprite. The text fills about four fifths of it. */
const LABEL_HEIGHT = 0.45;
const CANVAS_HEIGHT = 80;
const FONT_SIZE = 56;
const PADDING = 12;
const FONT = `${FONT_SIZE}px "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", system-ui, sans-serif`;
const SLANT = Math.PI / 4;

/** Where on the sprite its position sits, so the text starts at `label.at` and grows along `label.away`. */
export function anchorOf(away: Point): { readonly center: readonly [number, number]; readonly rotation: number } {
  const [x, y, z] = away;
  if (y !== 0) {
    // Names stacked along y would collide side by side, so they lean away from one another.
    return { center: [y > 0 ? 0 : 1, 0.5], rotation: SLANT };
  }
  return { center: [x + z >= 0 ? 0 : 1, 0.5], rotation: 0 };
}

/** The two ends of the line a label of this width covers. */
export function labelSpan(at: Point, away: Point, width: number): readonly [Point, Point] {
  if (anchorOf(away).rotation !== 0) {
    const lean = Math.sign(away[1]) * width * Math.SQRT1_2;
    return [at, [at[0] + lean, at[1] + lean, at[2]]];
  }
  return [at, [at[0] + away[0] * width, at[1] + away[1] * width, at[2] + away[2] * width]];
}

function drawText(text: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (context === null) return canvas;
  context.font = FONT;
  canvas.width = Math.ceil(context.measureText(text).width) + PADDING * 2;
  canvas.height = CANVAS_HEIGHT;
  context.font = FONT;
  context.fillStyle = LABEL_COLOR;
  context.textBaseline = 'middle';
  context.fillText(text, PADDING, CANVAS_HEIGHT / 2);
  return canvas;
}

function spriteOf(label: CubeLabel): { readonly sprite: Sprite; readonly width: number } {
  const canvas = drawText(label.text);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const sprite = new Sprite(new SpriteMaterial({ map: texture, transparent: true }));
  const width = (LABEL_HEIGHT * canvas.width) / canvas.height;
  const { center, rotation } = anchorOf(label.away);
  sprite.scale.set(width, LABEL_HEIGHT, 1);
  sprite.center.set(...center);
  sprite.material.rotation = rotation;
  sprite.position.set(...label.at);
  return { sprite, width };
}

/** One sprite per label, and the points the labels cover. */
export function buildLabels(labels: readonly CubeLabel[]): { readonly group: Group; readonly extent: readonly Point[] } {
  const group = new Group();
  const extent = labels.flatMap((label) => {
    const { sprite, width } = spriteOf(label);
    group.add(sprite);
    return labelSpan(label.at, label.away, width);
  });
  return { group, extent };
}
