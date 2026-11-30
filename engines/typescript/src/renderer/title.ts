import { segmentsOverlap } from './overlap.ts';
import type { Disc, ScreenPoint } from './overlap.ts';

/** A rectangle on the screen, in the same units as `ScreenPoint`. */
export type ScreenBox = { readonly minX: number; readonly minY: number; readonly maxX: number; readonly maxY: number };
export type TitleSize = { readonly width: number; readonly height: number };
export type TitleSpot = {
  /** Where on the sprite its position sits. */
  readonly center: readonly [number, number];
  /** The screen point of the sprite's position. */
  readonly pivot: ScreenPoint;
  readonly box: ScreenBox;
};

/** The title is pushed this many gaps away at most before the spot is given up. */
const MAX_PUSH = 3;
const PUSH_STEPS = 16;
/** Below this share of the direction lying across the arrow, the side the title belongs on is not clear. */
const MIN_ACROSS = 0.2;

/** A direction this much steeper than the other axis counts as along that axis, and anything between is a diagonal. */
const DIAGONAL_RATIO = 2;

/**
 * Where on the sprite its position sits, so the text starts at the position and grows along `direction` on the
 * screen. Mostly sideways, the near end is held and the text is centred up and down. Mostly up or down, the
 * near edge is held and the text is centred across. On a diagonal the near corner is held, so a wide text
 * does not lie across the line it leaves.
 */
export function titleAnchor(direction: ScreenPoint): [number, number] {
  const [dx, dy] = direction;
  const horizontal = dx >= 0 ? 0 : 1;
  const vertical = dy >= 0 ? 0 : 1;
  if (Math.abs(dx) >= Math.abs(dy) * DIAGONAL_RATIO) return [horizontal, 0.5];
  if (Math.abs(dy) >= Math.abs(dx) * DIAGONAL_RATIO) return [0.5, vertical];
  return [horizontal, vertical];
}

export function boxOf(pivot: ScreenPoint, center: readonly [number, number], { width, height }: TitleSize): ScreenBox {
  const minX = pivot[0] - center[0] * width;
  const minY = pivot[1] - center[1] * height;
  return { minX, minY, maxX: minX + width, maxY: minY + height };
}

/** Whether the segment comes within `margin` of the box, or lies inside it. */
export function boxTouchesSegment(box: ScreenBox, segment: readonly [ScreenPoint, ScreenPoint], margin: number): boolean {
  const { minX, minY, maxX, maxY } = box;
  const inside = ([x, y]: ScreenPoint) => x >= minX - margin && x <= maxX + margin && y >= minY - margin && y <= maxY + margin;
  if (inside(segment[0]) && inside(segment[1])) return true;
  const corners: readonly ScreenPoint[] = [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]];
  return corners.some((corner, index) => segmentsOverlap(segment, margin, [corner, corners[(index + 1) % 4]!], 0));
}

export function boxesOverlap(a: ScreenBox, b: ScreenBox, margin: number): boolean {
  return a.minX - margin <= b.maxX && b.minX - margin <= a.maxX && a.minY - margin <= b.maxY && b.minY - margin <= a.maxY;
}

export function boxTouchesDisc(box: ScreenBox, { center, radius }: Disc): boolean {
  const nearX = Math.min(box.maxX, Math.max(box.minX, center[0]));
  const nearY = Math.min(box.maxY, Math.max(box.minY, center[1]));
  return Math.hypot(center[0] - nearX, center[1] - nearY) <= radius;
}

/**
 * Where a title of `size` sits beside an arrow, on the side `away` points to. The title leaves from the middle of
 * the arrow across it, not along `away` itself, so it never slides along the arrow when the axis is foreshortened.
 * It starts `gap` off the arrow and moves further out until the box is `clearance` clear of the arrow and
 * `free` accepts it. `undefined` when no spot within reach does, when the arrow has no length, or `away` lies along the arrow so that no side is clear.
 */
export function placeTitle(
  arrow: readonly [ScreenPoint, ScreenPoint],
  away: ScreenPoint,
  size: TitleSize,
  { gap, clearance }: { readonly gap: number; readonly clearance: number },
  free: (box: ScreenBox) => boolean = () => true,
): TitleSpot | undefined {
  const [[ax, ay], [bx, by]] = arrow;
  const length = Math.hypot(bx - ax, by - ay);
  const awayLength = Math.hypot(away[0], away[1]);
  if (length === 0 || awayLength === 0) return undefined;
  const across: ScreenPoint = [-(by - ay) / length, (bx - ax) / length];
  const lean = (across[0] * away[0] + across[1] * away[1]) / awayLength;
  if (Math.abs(lean) < MIN_ACROSS) return undefined;
  const side: ScreenPoint = [across[0] * Math.sign(lean), across[1] * Math.sign(lean)];
  const center = titleAnchor(side);
  const middle: ScreenPoint = [(ax + bx) / 2, (ay + by) / 2];
  for (let step = 0; step <= PUSH_STEPS; step += 1) {
    const distance = gap * (1 + ((MAX_PUSH - 1) * step) / PUSH_STEPS);
    const pivot: ScreenPoint = [middle[0] + side[0] * distance, middle[1] + side[1] * distance];
    const box = boxOf(pivot, center, size);
    if (!boxTouchesSegment(box, arrow, clearance) && free(box)) return { center, pivot, box };
  }
  return undefined;
}
