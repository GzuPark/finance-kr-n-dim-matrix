import { CanvasTexture, Group, Sprite, SpriteMaterial, SRGBColorSpace } from 'three';
import type { PerspectiveCamera } from 'three';

import type { CubeLabel, CubeLabelRun, LabelPlace, Point } from '../view/index.ts';
import { CELL_EDGE } from './cells.ts';
import { overlapsAny, projectDiscs, textSegment, toScreen } from './overlap.ts';
import { chooseEdge, overlapsFootprint, showFootprints } from './placement.ts';
import type { DiscPool, ScreenPoint } from './overlap.ts';
import type { Footprint } from './placement.ts';


/** World height of the label sprite. The text fills about four fifths of it. */
const LABEL_HEIGHT = 0.4;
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
const LABEL_CLEARANCE = 1.15;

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
  /** The points the labels cover at the first edge of each run, which the start view fits. */
  readonly extent: readonly Point[];
  /**
   * Puts each run of labels on one edge of the cube, as `camera` sees it, and turns the text to grow away from
   * the cube. A run takes the edge where most of its names overlap neither a block nor a name of an earlier run,
   * and keeps its edge until another has more. A name that still overlaps is hidden. Call before every render.
   */
  face(camera: PerspectiveCamera): void;
};

/** Where one label would sit on one edge of its run, as the screen shows it. */
type Spot = {
  clear: boolean;
  readonly center: [number, number];
  rotation: number;
  readonly segment: [[number, number], [number, number]];
  halfThickness: number;
};

type Built = { readonly sprite: Sprite; readonly width: number; readonly spots: readonly Spot[] };
type BuiltRun = {
  readonly labels: readonly CubeLabel[];
  readonly built: readonly Built[];
  readonly clearCounts: number[];
  readonly feet: (Footprint | undefined)[];
  readonly shown: boolean[];
  previous: number | undefined;
};

const newSpot = (): Spot => ({ clear: false, center: [0, 0], rotation: 0, segment: [[0, 0], [0, 0]], halfThickness: 0 });

const anchor: [number, number] = [0, 0];
const tipAnchor: [number, number] = [0, 0];
const tip: [number, number, number] = [0, 0, 0];

/** Writes where `place` puts a label of `width` into `spot`. False when the place is behind the camera. */
function locate(place: LabelPlace, width: number, camera: PerspectiveCamera, spot: Spot): boolean {
  const { at, away } = place;
  const scale = toScreen(at, camera, anchor);
  if (scale === undefined) return false;
  tip[0] = at[0] + away[0];
  tip[1] = at[1] + away[1];
  tip[2] = at[2] + away[2];
  if (toScreen(tip, camera, tipAnchor) === undefined) return false;
  const { center, rotation } = anchorOf(anchor, tipAnchor, isSlanted(away));
  spot.center[0] = center[0];
  spot.center[1] = center[1];
  spot.rotation = rotation;
  textSegment(anchor, center, rotation, width * scale, spot.segment);
  spot.halfThickness = TEXT_HALF_HEIGHT * scale;
  return true;
}

/** One sprite per label, and the points the labels cover. `blocks` are the centres of the blocks a label must not cover, and `color` is the text colour. */
export function buildLabels(runs: readonly CubeLabelRun[], blocks: readonly Point[], color: string): Labels {
  const pool: DiscPool = [];
  const placed: Footprint[] = [];
  const group = new Group();
  const built: BuiltRun[] = runs.map(({ labels }) => {
    const edges = labels[0]?.places.length ?? 0;
    const sprites = labels.map((label) => ({ ...spriteOf(label, color), spots: Array.from({ length: edges }, newSpot) }));
    for (const { sprite } of sprites) group.add(sprite);
    return { labels, built: sprites, clearCounts: Array<number>(edges).fill(0), feet: Array<Footprint | undefined>(labels.length).fill(undefined), shown: [], previous: undefined };
  });
  return {
    group,
    extent: built.flatMap((run) => run.labels.flatMap(({ places }, i) => labelSpan(places[0].at, places[0].away, run.built[i]!.width))),
    face(camera) {
      camera.updateMatrixWorld();
      const discs = projectDiscs(blocks, BLOCK_REACH, camera, pool);
      placed.length = 0;
      for (const run of built) {
        for (let edge = 0; edge < run.clearCounts.length; edge += 1) {
          let clear = 0;
          for (let i = 0; i < run.labels.length; i += 1) {
            const { width, spots } = run.built[i]!;
            const spot = spots[edge]!;
            spot.clear = locate(run.labels[i]!.places[edge]!, width, camera, spot) && !overlapsAny(spot.segment, spot.halfThickness, pool, discs) && !overlapsFootprint(spot, placed, LABEL_CLEARANCE);
            if (spot.clear) clear += 1;
          }
          run.clearCounts[edge] = clear;
        }
        const edge = chooseEdge(run.clearCounts, run.previous);
        run.previous = edge;
        for (let i = 0; i < run.labels.length; i += 1) {
          const spot = run.built[i]!.spots[edge]!;
          run.feet[i] = spot.clear ? spot : undefined;
        }
        showFootprints(run.feet, LABEL_CLEARANCE, run.shown);
        for (let i = 0; i < run.labels.length; i += 1) {
          const { sprite, spots } = run.built[i]!;
          sprite.visible = run.shown[i]!;
          if (!sprite.visible) continue;
          const spot = spots[edge]!;
          sprite.position.set(...run.labels[i]!.places[edge]!.at);
          sprite.center.set(...spot.center);
          sprite.material.rotation = spot.rotation;
          placed.push(spot);
        }
      }
    },
  };
}
