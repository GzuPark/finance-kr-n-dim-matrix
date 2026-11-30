import type { PerspectiveCamera } from 'three';

import type { AxisEdge, Point } from '../view/index.ts';
import { overlapsAny, toScreen } from './overlap.ts';
import type { Disc, ScreenPoint } from './overlap.ts';
import { boxesOverlap, boxTouchesDisc, boxTouchesSegment, placeTitle } from './title.ts';
import type { ScreenBox, TitleSize, TitleSpot } from './title.ts';

/**
 * The edge an axis takes, given how well it fits on each edge. The edge it took last time stays unless another
 * edge scores strictly more. Among edges with the most, the first wins.
 */
export function chooseEdge(scores: readonly number[], previous: number | undefined): number {
  let best = previous !== undefined && previous < scores.length ? previous : 0;
  for (let edge = 0; edge < scores.length; edge += 1) {
    if (scores[edge]! > scores[best]!) best = edge;
  }
  return best;
}

/**
 * How good an edge is. A place for the title comes first: a line without its title says nothing, while a thin line
 * passing over a block still reads. Then the score against every block, and last the score against the undimmed
 * blocks alone, so a line that cannot clear everything at least stays off the slice that is pulled out.
 */
export const edgeRank = (all: 0 | 1 | 2, undimmed: 0 | 1 | 2, titled = all === 2): number => (titled ? 9 : 0) + all * 3 + undimmed;

/** What earlier axes already hold on the screen. */
export type Placed = {
  readonly lines: { readonly segment: readonly [ScreenPoint, ScreenPoint]; readonly halfThickness: number }[];
  readonly boxes: ScreenBox[];
};

/** Sizes in world units. */
export type EdgeSizes = {
  readonly title: TitleSize;
  /** From the line to the nearest edge of its title. */
  readonly gap: number;
  /** The least space kept between a title and a line or another title. */
  readonly clearance: number;
  /** Half the thickness of the line. */
  readonly lineReach: number;
};

/**
 * How one edge looks on the screen. `score` is 2 when the line and its title both stay off every block and
 * every earlier axis, 1 when only the line does, and 0 otherwise, including when a point is behind the camera.
 * `segment` and `spot` are absent when they cannot be placed. `middle` and `scale` are where the line's middle
 * falls on the screen and how many screen units a world unit spans there.
 */
export type Fit = {
  score: 0 | 1 | 2;
  segment?: readonly [ScreenPoint, ScreenPoint];
  spot?: TitleSpot;
  middle: ScreenPoint;
  scale: number;
};

const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

/** Call `camera.updateMatrixWorld()` first. Only the first `count` of `discs` are blocks. */
export function fitEdge(edge: AxisEdge, sizes: EdgeSizes, camera: PerspectiveCamera, discs: readonly Disc[], count: number, placed: Placed): Fit {
  const fit: Fit = { score: 0, middle: [0, 0], scale: 0 };
  const { from, to, away } = edge;
  const point = mid(from, to);
  const start: [number, number] = [0, 0];
  const end: [number, number] = [0, 0];
  const tipAt: [number, number] = [0, 0];
  const middle: [number, number] = [0, 0];
  const scale = toScreen(point, camera, middle);
  if (scale === undefined || toScreen(from, camera, start) === undefined || toScreen(to, camera, end) === undefined || toScreen([point[0] + away[0], point[1] + away[1], point[2] + away[2]], camera, tipAt) === undefined) return fit;
  fit.middle = middle;
  fit.scale = scale;
  const segment: readonly [ScreenPoint, ScreenPoint] = [start, end];
  fit.segment = segment;
  const lineHalf = sizes.lineReach * scale;
  const margin = sizes.clearance * scale;
  const lineClear = !overlapsAny(segment, lineHalf, discs, count) && placed.boxes.every((box) => !boxTouchesSegment(box, segment, lineHalf + margin));
  const touchesBlock = (box: ScreenBox): boolean => {
    for (let index = 0; index < count; index += 1) if (boxTouchesDisc(box, discs[index]!)) return true;
    return false;
  };
  const free = (box: ScreenBox) =>
    !touchesBlock(box) &&
    placed.lines.every((line) => !boxTouchesSegment(box, line.segment, line.halfThickness + margin)) &&
    placed.boxes.every((other) => !boxesOverlap(box, other, margin));
  const spot = placeTitle(segment, [tipAt[0] - middle[0], tipAt[1] - middle[1]], { width: sizes.title.width * scale, height: sizes.title.height * scale }, { gap: sizes.gap * scale, clearance: lineHalf + margin }, free);
  if (spot !== undefined) fit.spot = spot;
  fit.score = lineClear ? (spot !== undefined ? 2 : 1) : 0;
  return fit;
}
