import type { Point } from '../view/index.ts';

/** How long a change of view takes. */
export const MOVEMENT_MS = 450;

/**
 * Where the camera stands: the point it looks at, the unit vector from that point to the camera, how far away,
 * and the unit vector that is up on the screen. `up` is always the upright one that `OrbitControls` gives
 * (`uprightOf`), and it matters only straight above or below the target, where the direction alone does not say
 * which way the picture is turned.
 */
export type CameraPose = { readonly target: Point; readonly direction: Point; readonly distance: number; readonly up: Point };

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

/** The angle down from `+y` and the angle about `+y` from `+z`, as `OrbitControls` measures them. */
type Angles = { readonly polar: number; readonly azimuth: number };

const directionOf = ({ polar, azimuth }: Angles): Point => [Math.sin(polar) * Math.sin(azimuth), Math.cos(polar), Math.sin(polar) * Math.cos(azimuth)];
const upOf = ({ polar, azimuth }: Angles): Point => [-Math.cos(polar) * Math.sin(azimuth), Math.sin(polar), -Math.cos(polar) * Math.cos(azimuth)];

/** Straight above or below the target the direction has no azimuth, so it is read from the screen's up. */
function anglesOf({ direction, up }: CameraPose): Angles {
  const [x, y, z] = direction;
  const polar = Math.acos(Math.min(1, Math.max(-1, y)));
  if (Math.hypot(x, z) > 1e-9) return { polar, azimuth: Math.atan2(x, z) };
  const side = y > 0 ? -1 : 1;
  return { polar, azimuth: Math.atan2(side * up[0], side * up[2]) };
}

/** The up on the screen of a camera seen from `direction` that `OrbitControls` keeps upright. Straight above, the back (`-z`) is up. */
export function uprightOf(direction: Point): Point {
  const [x, y, z] = direction;
  const polar = Math.acos(Math.min(1, Math.max(-1, y)));
  return upOf({ polar, azimuth: Math.hypot(x, z) > 1e-9 ? Math.atan2(x, z) : 0 });
}

/** The shorter way round from `a` to `b`. */
const turnOf = (a: number, b: number): number => ((((b - a) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;

/**
 * The camera is interpolated as its target, the angles it is seen from, and its distance, not as a position, so
 * a turn of the view keeps the distance instead of cutting through the cube. The angles are those `OrbitControls`
 * turns, so the picture stays upright on the way, and toward a pose straight above the azimuth turns all the way
 * to the pose's own, so the picture does not snap round on the last frame.
 */
function poseAt(from: CameraPose, to: CameraPose, t: number): CameraPose {
  const a = anglesOf(from);
  const b = anglesOf(to);
  const angles = { polar: mix(a.polar, b.polar, t), azimuth: a.azimuth + turnOf(a.azimuth, b.azimuth) * t };
  return { target: mixPoint(from.target, to.target, t), direction: directionOf(angles), distance: mix(from.distance, to.distance, t), up: upOf(angles) };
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
