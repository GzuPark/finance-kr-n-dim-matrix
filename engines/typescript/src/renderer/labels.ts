import { CanvasTexture, Group, Sprite, SpriteMaterial, SRGBColorSpace } from 'three';
import type { PerspectiveCamera } from 'three';

import type { CubeLabel, CubeLabelRun, Point } from '../view/index.ts';
import { CELL_EDGE } from './cells.ts';
import { overlapsAny, projectDiscs, segmentsOverlap, textSegment, toScreen } from './overlap.ts';
import { choosePlace } from './placement.ts';
import type { DiscPool, ScreenPoint } from './overlap.ts';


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
/** Two labels keep this much more than touching apart, as a multiple of the letter height, so neighbours do not read as one. */
const LABEL_CLEARANCE = 1.3;

/**
 * Where on the sprite its position sits, so the text starts at the place and grows away from the cube as the
 * camera sees it. `at` and `tip` are a place's `at` and `at + away` projected onto the screen.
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

function drawText(text: string, color: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (context === null) return canvas;
  context.font = FONT;
  canvas.width = Math.ceil(context.measureText(text).width) + PADDING * 2;
  canvas.height = CANVAS_HEIGHT;
  context.font = FONT;
  context.fillStyle = color;
  context.textBaseline = 'middle';
  context.fillText(text, PADDING, CANVAS_HEIGHT / 2);
  return canvas;
}

function spriteOf(label: CubeLabel, color: string): { readonly sprite: Sprite; readonly width: number } {
  const canvas = drawText(label.text, color);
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
  /** The points the labels cover at their first places, which the start view fits. */
  readonly extent: readonly Point[];
  /**
   * Puts each label on the first of its places where its text overlaps neither a block nor a label placed before
   * it, as `camera` sees it, and turns the text to grow away from the cube. A label with no free place is hidden.
   * Call before every render.
   */
  face(camera: PerspectiveCamera): void;
};

type Placed = readonly [ScreenPoint, ScreenPoint];

/** One sprite per label, and the points the labels cover. `blocks` are the centres of the blocks a label must not cover, and `color` is the text colour. */
export function buildLabels(runs: readonly CubeLabelRun[], blocks: readonly Point[], color: string): Labels {
  const pool: DiscPool = [];
  const anchor: [number, number] = [0, 0];
  const tipAnchor: [number, number] = [0, 0];
  const tip: [number, number, number] = [0, 0, 0];
  const placed: { segment: [[number, number], [number, number]]; halfThickness: number }[] = [];
  const group = new Group();
  const labels = runs.flatMap((run) => run.labels);
  const built = labels.map((label) => ({ label, ...spriteOf(label, color), used: 0 }));
  for (const { sprite } of built) group.add(sprite);
  return {
    group,
    extent: built.flatMap(({ label, width }) => labelSpan(label.places[0].at, label.places[0].away, width)),
    face(camera) {
      camera.updateMatrixWorld();
      const count = projectDiscs(blocks, BLOCK_REACH, camera, pool);
      let taken = 0;
      for (const entry of built) {
        const { label, sprite, width } = entry;
        let found: { center: readonly [number, number]; rotation: number; segment: Placed; halfThickness: number } | undefined;
        const fits = (index: number): boolean => {
          const { at, away } = label.places[index]!;
          const scale = toScreen(at, camera, anchor);
          if (scale === undefined) return false;
          tip[0] = at[0] + away[0];
          tip[1] = at[1] + away[1];
          tip[2] = at[2] + away[2];
          if (toScreen(tip, camera, tipAnchor) === undefined) return false;
          const { center, rotation } = anchorOf(anchor, tipAnchor, isSlanted(away));
          const segment = textSegment(anchor, center, rotation, width * scale);
          const halfThickness = TEXT_HALF_HEIGHT * scale;
          if (overlapsAny(segment, halfThickness, pool, count)) return false;
          for (let other = 0; other < taken; other += 1) {
            const { segment: against, halfThickness: againstHalf } = placed[other]!;
            if (segmentsOverlap(segment, halfThickness * LABEL_CLEARANCE, against, againstHalf * LABEL_CLEARANCE)) return false;
          }
          found = { center, rotation, segment, halfThickness };
          return true;
        };
        const index = choosePlace(label.places.length, fits, entry.used);
        sprite.visible = index !== undefined && found !== undefined;
        if (index === undefined || found === undefined) continue;
        entry.used = index;
        sprite.position.set(...label.places[index]!.at);
        sprite.center.set(...found.center);
        sprite.material.rotation = found.rotation;
        const slot = (placed[taken] ??= { segment: [[0, 0], [0, 0]], halfThickness: 0 });
        slot.segment[0][0] = found.segment[0][0];
        slot.segment[0][1] = found.segment[0][1];
        slot.segment[1][0] = found.segment[1][0];
        slot.segment[1][1] = found.segment[1][1];
        slot.halfThickness = found.halfThickness;
        taken += 1;
      }
    },
  };
}
