import type { Disc, ScreenPoint } from './overlap.ts';

/** A rectangle on the screen, in the same units as `ScreenPoint`. */
export type ScreenBox = { readonly minX: number; readonly minY: number; readonly maxX: number; readonly maxY: number };
export type PillSize = { readonly width: number; readonly height: number };

/** Where a pill goes: which point of the sprite sits at `pivot`, and the box it then covers. */
export type PillSpot = {
  readonly center: readonly [number, number];
  readonly pivot: ScreenPoint;
  readonly box: ScreenBox;
};

/** World height of a pill, seen at the distance of the cube's middle. The text fills a little over half of it. */
export const PILL_HEIGHT = 0.72;

/** A direction this much steeper than the other axis counts as along that axis, and anything between is a diagonal. */
const DIAGONAL_RATIO = 2;

/** How many tries the push is split into. */
const PUSH_STEPS = 8;

/**
 * Where on the sprite its position sits, so the text starts at the position and grows along `direction` on the
 * screen. Mostly sideways, the near end is held and the text is centred up and down. Mostly up or down, the
 * near edge is held and the text is centred across. On a diagonal the near corner is held, so a wide text
 * does not lie across the line it leaves.
 */
export function pillAnchor(direction: ScreenPoint): [number, number] {
  const [dx, dy] = direction;
  const horizontal = dx >= 0 ? 0 : 1;
  const vertical = dy >= 0 ? 0 : 1;
  if (Math.abs(dx) >= Math.abs(dy) * DIAGONAL_RATIO) return [horizontal, 0.5];
  if (Math.abs(dy) >= Math.abs(dx) * DIAGONAL_RATIO) return [0.5, vertical];
  return [horizontal, vertical];
}

/** The box a pill of `size` covers when `center` of its sprite sits at `pivot`. */
export function boxOf(pivot: ScreenPoint, center: readonly [number, number], { width, height }: PillSize): ScreenBox {
  const minX = pivot[0] - center[0] * width;
  const minY = pivot[1] - center[1] * height;
  return { minX, minY, maxX: minX + width, maxY: minY + height };
}

/** Whether the boxes come within `margin` of each other, or overlap. */
export function boxesOverlap(a: ScreenBox, b: ScreenBox, margin: number): boolean {
  return a.minX - margin <= b.maxX && b.minX - margin <= a.maxX && a.minY - margin <= b.maxY && b.minY - margin <= a.maxY;
}

/** Whether the box reaches into the disc of a block. */
export function boxTouchesDisc(box: ScreenBox, { center, radius }: Disc): boolean {
  const nearX = Math.min(box.maxX, Math.max(box.minX, center[0]));
  const nearY = Math.min(box.maxY, Math.max(box.minY, center[1]));
  return Math.hypot(center[0] - nearX, center[1] - nearY) <= radius;
}

/**
 * The unit direction on the screen along which a pill leaves the end of a bar: the way the bar runs from `start`
 * to `end`. A bar seen nearly end on has no such way, and one that runs toward `middle` of the frame, as the
 * far end of a bar looked at steeply does, would put the pill over the blocks. Either way the pill leaves away
 * from `middle` instead. `undefined` when neither has a direction. `minLength` is the shortest bar that still
 * has one.
 */
export function outwardOf(start: ScreenPoint, end: ScreenPoint, middle: ScreenPoint, minLength: number): ScreenPoint | undefined {
  const along: ScreenPoint = [end[0] - start[0], end[1] - start[1]];
  const alongLength = Math.hypot(along[0], along[1]);
  const away: ScreenPoint = [end[0] - middle[0], end[1] - middle[1]];
  const awayLength = Math.hypot(away[0], away[1]);
  const leaves = along[0] * away[0] + along[1] * away[1] >= 0;
  if (alongLength >= minLength && (leaves || awayLength === 0)) return [along[0] / alongLength, along[1] / alongLength];
  return awayLength === 0 ? undefined : [away[0] / awayLength, away[1] / awayLength];
}

/**
 * Where a pill of `size` sits just past `end`, growing away from it along `outward` so that it never lies over the
 * bar that ends there. It starts `gap` past the end and, while `blocked` says it covers something, moves further
 * out along `outward` up to `push` more. `undefined` when no spot within that is free, or `outward` has no length.
 */
export function placePill(
  end: ScreenPoint,
  outward: ScreenPoint,
  size: PillSize,
  { gap, push }: { readonly gap: number; readonly push: number },
  blocked: (box: ScreenBox) => boolean = () => false,
): PillSpot | undefined {
  const length = Math.hypot(outward[0], outward[1]);
  if (length === 0) return undefined;
  const unit: ScreenPoint = [outward[0] / length, outward[1] / length];
  const center = pillAnchor(unit);
  for (let step = 0; step <= PUSH_STEPS; step += 1) {
    const distance = gap + (push * step) / PUSH_STEPS;
    const pivot: ScreenPoint = [end[0] + unit[0] * distance, end[1] + unit[1] * distance];
    const box = boxOf(pivot, center, size);
    if (!blocked(box)) return { center, pivot, box };
  }
  return undefined;
}
