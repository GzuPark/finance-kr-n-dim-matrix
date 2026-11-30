import type { ScreenPoint } from './overlap.ts';
import { boxOf, titleAnchor } from './title.ts';
import type { ScreenBox, TitleSize } from './title.ts';

/** Where a pill goes: which point of the sprite sits at `pivot`, and the box it then covers. */
export type PillSpot = {
  readonly center: readonly [number, number];
  readonly pivot: ScreenPoint;
  readonly box: ScreenBox;
};

/** World height of a pill, seen at the distance of the cube's middle. The text fills a little over half of it. */
export const PILL_HEIGHT = 0.6;

/** How many tries the push is split into. */
const PUSH_STEPS = 8;

/**
 * The unit direction on the screen along which a pill leaves the end of a bar: the way the bar runs from `start`
 * to `end`. A bar seen nearly end on has no such way, and the pill leaves away from `middle` of the frame instead.
 * `undefined` when neither has a direction. `minLength` is the shortest bar that still has one.
 */
export function outwardOf(start: ScreenPoint, end: ScreenPoint, middle: ScreenPoint, minLength: number): ScreenPoint | undefined {
  const along: ScreenPoint = [end[0] - start[0], end[1] - start[1]];
  const alongLength = Math.hypot(along[0], along[1]);
  if (alongLength >= minLength) return [along[0] / alongLength, along[1] / alongLength];
  const away: ScreenPoint = [end[0] - middle[0], end[1] - middle[1]];
  const awayLength = Math.hypot(away[0], away[1]);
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
  size: TitleSize,
  { gap, push }: { readonly gap: number; readonly push: number },
  blocked: (box: ScreenBox) => boolean = () => false,
): PillSpot | undefined {
  const length = Math.hypot(outward[0], outward[1]);
  if (length === 0) return undefined;
  const unit: ScreenPoint = [outward[0] / length, outward[1] / length];
  const center = titleAnchor(unit);
  for (let step = 0; step <= PUSH_STEPS; step += 1) {
    const distance = gap + (push * step) / PUSH_STEPS;
    const pivot: ScreenPoint = [end[0] + unit[0] * distance, end[1] + unit[1] * distance];
    const box = boxOf(pivot, center, size);
    if (!blocked(box)) return { center, pivot, box };
  }
  return undefined;
}
