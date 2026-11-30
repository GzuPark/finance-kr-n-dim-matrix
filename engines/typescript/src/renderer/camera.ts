import { Box3, MathUtils, Vector3 } from 'three';

import type { Point } from '../view/index.ts';

/** Seen from the front, a little to the right and above. */
const VIEW_DIRECTION = new Vector3(0.7, 0.55, 1).normalize();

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
  const distance = radius / Math.sin(Math.min(halfVertical, halfHorizontal));
  return { target, position: target.clone().addScaledVector(VIEW_DIRECTION, distance), radius };
}
