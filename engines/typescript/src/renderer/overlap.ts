import { MathUtils, Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';

import type { Point } from '../view/index.ts';

/** A point on the screen. Both axes use the same unit, the half height of the view at a distance of one world unit scaled by that distance. */
export type ScreenPoint = readonly [number, number];

/** A block as the screen shows it. */
export type Disc = { readonly center: ScreenPoint; readonly radius: number };
type MutableDisc = { center: [number, number]; radius: number };

const inView = new Vector3();

/**
 * Where `point` falls on the screen, written into `out`, in units that are equal on both axes. Returns how many
 * screen units one world unit spans at that depth, or `undefined` when the point is behind the camera.
 * Call `camera.updateMatrixWorld()` first.
 */
export function toScreen(point: Point, camera: PerspectiveCamera, out: [number, number]): number | undefined {
  inView.set(...point).applyMatrix4(camera.matrixWorldInverse);
  const depth = -inView.z;
  if (depth <= camera.near) return undefined;
  const scale = 1 / (Math.tan(MathUtils.degToRad(camera.fov) / 2) * depth);
  out[0] = inView.x * scale;
  out[1] = inView.y * scale;
  return scale;
}

/**
 * How far from its projected centre a ball of world `radius` around the point last given to `toScreen` reaches on
 * the screen. A ball off the line of sight is stretched away from the middle of the screen, so this is how far its
 * outer edge lies: tan(θ + α) − tan θ, with θ the angle of the centre off the line of sight and α the angle the
 * ball spans. A ball that reaches the side of the camera covers everything.
 */
function ballReach(radius: number, fov: number): number {
  const depth = -inView.z;
  const off = Math.hypot(inView.x, inView.y);
  const angle = Math.atan2(off, depth);
  const spread = Math.asin(Math.min(1, radius / Math.hypot(off, depth)));
  if (angle + spread >= Math.PI / 2) return Infinity;
  return (Math.tan(angle + spread) - off / depth) / Math.tan(MathUtils.degToRad(fov) / 2);
}

/** Reusable storage for the discs of one render. */
export type DiscPool = MutableDisc[];

/** Puts a disc covering a ball of world `radius` around each visible centre into the front of `pool` and returns how many. */
export function projectDiscs(centers: readonly Point[], radius: number, camera: PerspectiveCamera, pool: DiscPool): number {
  let count = 0;
  for (const center of centers) {
    const disc = (pool[count] ??= { center: [0, 0], radius: 0 });
    if (toScreen(center, camera, disc.center) === undefined) continue;
    disc.radius = ballReach(radius, camera.fov);
    count += 1;
  }
  return count;
}
