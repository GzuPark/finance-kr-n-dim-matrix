import { CanvasTexture, Group, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';

import type { CubeLabel, Point } from '../view/index.ts';
import { CELL_EDGE } from './cells.ts';
import { overlapsAny, projectDiscs, textSegment, toScreen } from './overlap.ts';
import type { DiscPool, ScreenPoint } from './overlap.ts';
import { LABEL_COLOR } from './palette.ts';

/** World height of the label sprite. The text fills about four fifths of it. */
const LABEL_HEIGHT = 0.45;
const CANVAS_HEIGHT = 80;
const FONT_SIZE = 56;
const PADDING = 12;
const FONT = `${FONT_SIZE}px "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", system-ui, sans-serif`;
const SLANT = Math.PI / 4;

/** Names stacked along y would collide side by side, so they lean instead. */
const isSlanted = (away: Point): boolean => away[1] !== 0;
/** Half the height of the letters, in world units. The letters fill about half of the sprite. */
const TEXT_HALF_HEIGHT = LABEL_HEIGHT * 0.3;
/** How far a block reaches from its centre on the screen, a little beyond the half diagonal of one face. */
const BLOCK_REACH = CELL_EDGE * 0.6;

/**
 * Where on the sprite its position sits, so the text starts at `label.at` and grows away from the cube as the
 * camera sees it. `at` and `tip` are `label.at` and `label.at + away` projected onto the screen.
 */
export function anchorOf(at: ScreenPoint, tip: ScreenPoint, slanted: boolean): { readonly center: readonly [number, number]; readonly rotation: number } {
  if (slanted) return { center: [tip[1] >= at[1] ? 0 : 1, 0.5], rotation: SLANT };
  return { center: [tip[0] >= at[0] ? 0 : 1, 0.5], rotation: 0 };
}

/** The two ends of the line a label of this width covers. */
export function labelSpan(at: Point, away: Point, width: number): readonly [Point, Point] {
  if (isSlanted(away)) {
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
  sprite.scale.set(width, LABEL_HEIGHT, 1);
  sprite.position.set(...label.places[0].at);
  return { sprite, width };
}

export type Labels = {
  readonly group: Group;
  readonly extent: readonly Point[];
  /**
   * Turns each text to grow away from the cube as `camera` sees it, and hides a text that overlaps a block on the
   * screen. Call before every render.
   */
  face(camera: PerspectiveCamera): void;
};

const scratch = new Vector3();
const projected = (point: Point, camera: PerspectiveCamera): ScreenPoint => {
  const { x, y } = scratch.set(...point).project(camera);
  return [x, y];
};

/** One sprite per label, and the points the labels cover. `blocks` are the centres of the blocks a label must not cover. */
export function buildLabels(labels: readonly CubeLabel[], blocks: readonly Point[]): Labels {
  const pool: DiscPool = [];
  const anchor: [number, number] = [0, 0];
  const group = new Group();
  const built = labels.map((label) => ({ label, ...spriteOf(label) }));
  for (const { sprite } of built) group.add(sprite);
  return {
    group,
    extent: built.flatMap(({ label, width }) => labelSpan(label.places[0].at, label.places[0].away, width)),
    face(camera) {
      camera.updateMatrixWorld();
      const count = projectDiscs(blocks, BLOCK_REACH, camera, pool);
      for (const { label, sprite, width } of built) {
        const { at, away } = label.places[0];
        const tip: Point = [at[0] + away[0], at[1] + away[1], at[2] + away[2]];
        const { center, rotation } = anchorOf(projected(at, camera), projected(tip, camera), isSlanted(away));
        sprite.center.set(...center);
        sprite.material.rotation = rotation;
        const scale = toScreen(at, camera, anchor);
        sprite.visible = scale === undefined || !overlapsAny(textSegment(anchor, center, rotation, width * scale), TEXT_HALF_HEIGHT * scale, pool, count);
      }
    },
  };
}
