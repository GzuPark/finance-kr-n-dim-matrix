import { Box3, MathUtils, Vector3 } from 'three';

import type { Point } from '../view/index.ts';

/** Seen from the front, a little to the right and above. */
const VIEW_DIRECTION = new Vector3(1, 1.45, 1.3).normalize();

const UP = new Vector3(0, 1, 0);
/** Room left around the model, as a share of the distance. */
const MARGIN = 1.05;

function boundsOf(points: readonly Point[]): Box3 {
  return new Box3().setFromPoints(points.map((point) => new Vector3(...point)));
}

/** Changes exactly when the box around the points changes. */
export function boundsKey(points: readonly Point[]): string {
  const { min, max } = boundsOf(points);
  return [...min.toArray(), ...max.toArray()].join();
}

export type StartView = { readonly target: Vector3; readonly position: Vector3; readonly radius: number };

/** Where to stand to see every point, for a camera with this vertical field of view in degrees. */
export function startView(points: readonly Point[], aspect: number, fovDegrees: number): StartView {
  const bounds = boundsOf(points);
  const target = bounds.getCenter(new Vector3());
  const radius = Math.max(bounds.getSize(new Vector3()).length() / 2, 1);
  const halfVertical = MathUtils.degToRad(fovDegrees) / 2;
  const halfHorizontal = Math.atan(Math.tan(halfVertical) * aspect);
  const right = new Vector3().crossVectors(UP, VIEW_DIRECTION).normalize();
  const up = new Vector3().crossVectors(VIEW_DIRECTION, right);
  const { min, max } = bounds;
  let distance = 0;
  if (!bounds.isEmpty()) {
    for (const x of [min.x, max.x]) {
      for (const y of [min.y, max.y]) {
        for (const z of [min.z, max.z]) {
          const corner = new Vector3(x, y, z).sub(target);
          const towards = corner.dot(VIEW_DIRECTION);
          distance = Math.max(distance, towards + Math.abs(corner.dot(up)) / Math.tan(halfVertical), towards + Math.abs(corner.dot(right)) / Math.tan(halfHorizontal));
        }
      }
    }
  }
  distance = Math.max(distance * MARGIN, 1);
  return { target, position: target.clone().addScaledVector(VIEW_DIRECTION, distance), radius };
}

/** What a new canvas shape does to the view: fit it again, follow it with the zoom limits only, or nothing. */
export type Reframe = 'fit' | 'limits' | 'none';

/**
 * `framedAt` is the aspect the view was last framed for, `undefined` before the canvas had a size. The first
 * size always fits. A new aspect fits again unless the user has moved the camera since the last fit, and then
 * only the zoom limits follow, so the user keeps their view and can still zoom out to see everything.
 */
export function reframe(framedAt: number | undefined, aspect: number, moved: boolean): Reframe {
  if (framedAt === undefined) return 'fit';
  if (aspect === framedAt) return 'none';
  return moved ? 'limits' : 'fit';
}
