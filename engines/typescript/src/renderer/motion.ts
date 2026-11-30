import type { Point } from '../view/index.ts';

/** How long a change of view takes. */
export const MOVEMENT_MS = 450;

/** Where the camera stands: the point it looks at, the unit vector from that point to the camera, and how far away. */
export type CameraPose = { readonly target: Point; readonly direction: Point; readonly distance: number };

/** `Placed.fade` of a block that is not drawn at all. */
export const GONE_FADE = 2;

/** One block as it is drawn. `fade` is 0 for a solid block, 1 for a faint one and `GONE_FADE` for one that is not drawn. */
export type Placed = { readonly at: Point; readonly fade: number };

/** Everything a movement changes, with the blocks by their identity. */
export type Frame = { readonly cells: ReadonlyMap<string, Placed>; readonly pose: CameraPose };

/** A movement from one frame to another. It has no clock of its own, so every function takes the time. */
export type Movement = { readonly from: Frame; readonly to: Frame; readonly start: number; readonly duration: number };

/** Slow at both ends, with the same value as the progress at the middle. */
export function ease(progress: number): number {
  const t = Math.min(1, Math.max(0, progress));
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

export function begin(from: Frame, to: Frame, start: number, duration: number): Movement {
  return { from, to, start, duration };
}

export function finished({ start, duration }: Movement, now: number): boolean {
  return now - start >= duration;
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const mixPoint = (a: Point, b: Point, t: number): Point => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** Along the great circle from unit vector `a` to `b`. Exactly opposite vectors turn through an arbitrary perpendicular. */
function turn(a: Point, b: Point, t: number): Point {
  const dot = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  if (dot > 1 - 1e-9) return mixPoint(a, b, t);
  if (dot < -1 + 1e-9) {
    const side: Point = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const raw: Point = [a[1] * side[2] - a[2] * side[1], a[2] * side[0] - a[0] * side[2], a[0] * side[1] - a[1] * side[0]];
    const length = Math.hypot(...raw);
    const along = Math.cos(t * Math.PI);
    const across = Math.sin(t * Math.PI) / length;
    return [a[0] * along + raw[0] * across, a[1] * along + raw[1] * across, a[2] * along + raw[2] * across];
  }
  const angle = Math.acos(dot);
  const from = Math.sin((1 - t) * angle) / Math.sin(angle);
  const to = Math.sin(t * angle) / Math.sin(angle);
  return [a[0] * from + b[0] * to, a[1] * from + b[1] * to, a[2] * from + b[2] * to];
}

/**
 * The camera is interpolated as its target, the direction it is seen from, and its distance, not as a position,
 * so a turn of the view keeps the distance instead of cutting through the cube.
 */
function poseAt(from: CameraPose, to: CameraPose, t: number): CameraPose {
  return { target: mixPoint(from.target, to.target, t), direction: turn(from.direction, to.direction, t), distance: mix(from.distance, to.distance, t) };
}

/**
 * The frame at `now`. A block in both frames moves and fades between them. A block only in `to` fades in at its
 * place from not drawn, and one only in `from` fades out at its place, so while the movement runs the result has
 * the blocks of both. When it is over it has the blocks of `to`.
 */
export function frameAt({ from, to, start, duration }: Movement, now: number): Frame {
  const t = duration <= 0 ? 1 : ease((now - start) / duration);
  if (t >= 1) return to;
  const cells = new Map<string, Placed>();
  for (const [key, target] of to.cells) {
    const origin = from.cells.get(key) ?? { at: target.at, fade: GONE_FADE };
    cells.set(key, { at: mixPoint(origin.at, target.at, t), fade: mix(origin.fade, target.fade, t) });
  }
  for (const [key, origin] of from.cells) {
    if (!to.cells.has(key)) cells.set(key, { at: origin.at, fade: mix(origin.fade, GONE_FADE, t) });
  }
  return { cells, pose: poseAt(from.pose, to.pose, t) };
}

/** A new movement to `to` that starts from what `movement` shows at `now`, so nothing jumps. */
export function retarget(movement: Movement, now: number, to: Frame, duration: number): Movement {
  return begin(frameAt(movement, now), to, now, duration);
}
