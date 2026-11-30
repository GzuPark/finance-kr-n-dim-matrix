import { MathUtils, Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';

import type { Point } from '../view/index.ts';

/** A point on the screen. Both axes use the same unit, the half height of the view at a distance of one world unit scaled by that distance. */
export type ScreenPoint = readonly [number, number];

/** A block as the screen shows it. */
export type Disc = { readonly center: ScreenPoint; readonly radius: number };
type MutableDisc = { center: [number, number]; radius: number };

/**
 * The line a text covers on the screen. It starts at `anchor`, which sits at `center` of the sprite, and runs
 * along the sprite's rotated x axis to the other end, `length` away.
 */
export function textSegment(anchor: ScreenPoint, center: readonly [number, number], rotation: number, length: number): readonly [ScreenPoint, ScreenPoint] {
  const reach = center[0] === 0 ? length : -length;
  return [anchor, [anchor[0] + reach * Math.cos(rotation), anchor[1] + reach * Math.sin(rotation)]];
}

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

/** Reusable storage for the discs of one render. */
export type DiscPool = MutableDisc[];

/** Puts a disc of world `radius` for each visible centre into the front of `pool` and returns how many. */
export function projectDiscs(centers: readonly Point[], radius: number, camera: PerspectiveCamera, pool: DiscPool): number {
  let count = 0;
  for (const center of centers) {
    const disc = (pool[count] ??= { center: [0, 0], radius: 0 });
    const scale = toScreen(center, camera, disc.center);
    if (scale === undefined) continue;
    disc.radius = radius * scale;
    count += 1;
  }
  return count;
}

/**
 * Whether the segment, thickened by `halfThickness` on both sides, touches any of the first `count` discs.
 * All units are equal on both axes.
 */
export function overlapsAny(segment: readonly [ScreenPoint, ScreenPoint], halfThickness: number, discs: readonly Disc[], count = discs.length): boolean {
  const [[ax, ay], [bx, by]] = segment;
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  for (let index = 0; index < count; index += 1) {
    const { center, radius } = discs[index]!;
    const along = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, ((center[0] - ax) * dx + (center[1] - ay) * dy) / lengthSquared));
    const reach = halfThickness + radius;
    if (Math.hypot(center[0] - ax - along * dx, center[1] - ay - along * dy) <= reach) return true;
  }
  return false;
}
