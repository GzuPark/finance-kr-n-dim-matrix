import { Box3, MathUtils, Vector3 } from 'three';

import type { CubeFocus, Point } from '../view/index.ts';
import { CELL_EDGE } from './cells.ts';
import { uprightOf } from './motion.ts';
import type { CameraPose } from './motion.ts';

/** Seen from the front, a little to the right and above. */
export const START_DIRECTION: Point = [1, 1.45, 1.3];
const VIEW_DIRECTION = new Vector3(...START_DIRECTION).normalize();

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
export function startView(points: readonly Point[], aspect: number, fovDegrees: number, direction: Point = VIEW_DIRECTION.toArray()): StartView {
  const toward = new Vector3(...direction).normalize();
  const bounds = boundsOf(points);
  const target = bounds.getCenter(new Vector3());
  const radius = Math.max(bounds.getSize(new Vector3()).length() / 2, 1);
  const halfVertical = MathUtils.degToRad(fovDegrees) / 2;
  const halfHorizontal = Math.atan(Math.tan(halfVertical) * aspect);
  const right = new Vector3().crossVectors(UP, toward);
  if (right.lengthSq() < 1e-12) right.set(1, 0, 0);
  right.normalize();
  const up = new Vector3().crossVectors(toward, right);
  const { min, max } = bounds;
  let distance = 0;
  if (!bounds.isEmpty()) {
    for (const x of [min.x, max.x]) {
      for (const y of [min.y, max.y]) {
        for (const z of [min.z, max.z]) {
          const corner = new Vector3(x, y, z).sub(target);
          const towards = corner.dot(toward);
          distance = Math.max(distance, towards + Math.abs(corner.dot(up)) / Math.tan(halfVertical), towards + Math.abs(corner.dot(right)) / Math.tan(halfHorizontal));
        }
      }
    }
  }
  distance = Math.max(distance * MARGIN, 1);
  return { target, position: target.clone().addScaledVector(toward, distance), radius };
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

/** The rectangle of the view plane, from the slice's centre, that must be on screen. `minX` is toward the viewer's left. */
export type ViewBox = { readonly minX: number; readonly maxX: number; readonly minY: number; readonly maxY: number };

export type FrontView = { readonly target: Vector3; readonly position: Vector3; readonly radius: number };

/**
 * Where to stand to face the slice of `focus` with every corner of the slice and of `around`, the room its
 * names need, on screen. The camera looks along `-toward` and stays in the plane the slice is in, so a box that
 * reaches further to one side moves the view to that side instead of making the slice small on both.
 * Distance is measured to the front face of the cells.
 */
export function frontView(focus: CubeFocus, around: ViewBox | undefined, aspect: number, fovDegrees: number): FrontView {
  const toward = new Vector3(...focus.toward);
  const up = new Vector3(...focus.up);
  const across = new Vector3().crossVectors(up, toward);
  const halfWidth = focus.width / 2;
  const halfHeight = focus.height / 2;
  const minX = Math.min(-halfWidth, around?.minX ?? 0);
  const maxX = Math.max(halfWidth, around?.maxX ?? 0);
  const minY = Math.min(-halfHeight, around?.minY ?? 0);
  const maxY = Math.max(halfHeight, around?.maxY ?? 0);
  const halfVertical = MathUtils.degToRad(fovDegrees) / 2;
  const halfHorizontal = Math.atan(Math.tan(halfVertical) * aspect);
  const faceDistance = Math.max(((maxY - minY) / 2 / Math.tan(halfVertical)) * MARGIN, ((maxX - minX) / 2 / Math.tan(halfHorizontal)) * MARGIN, 1);
  const target = new Vector3(...focus.center).addScaledVector(across, (minX + maxX) / 2).addScaledVector(up, (minY + maxY) / 2);
  return { target, position: target.clone().addScaledVector(toward, faceDistance + CELL_EDGE / 2), radius: Math.max(maxX - minX, maxY - minY) / 2 };
}

const toPoint = (vector: Vector3): Point => [vector.x, vector.y, vector.z];

/** The pose of a camera at `position` looking at `target`, with `up` at the top of the screen (upright when absent). */
export function poseOf(target: Vector3, position: Vector3, up?: Point): CameraPose {
  const offset = position.clone().sub(target);
  const distance = Math.max(offset.length(), 1e-6);
  const direction = toPoint(offset.divideScalar(distance));
  return { target: toPoint(target), direction, distance, up: up ?? uprightOf(direction) };
}

export function positionOf({ target, direction, distance }: CameraPose): Vector3 {
  return new Vector3(...target).addScaledVector(new Vector3(...direction), distance);
}
