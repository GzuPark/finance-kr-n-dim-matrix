import type { Point } from '../view/index.ts';

export type Sign = -1 | 1;
/** Which side of the frame on each axis, as the sign of that axis's coordinate. */
export type Corner = readonly [x: Sign, y: Sign, z: Sign];

/** Between two corners equally near the camera, the one on the screen's left wins, by this much of a unit of nearness. */
const LEFT_WEIGHT = 0.05;
/** How much better another corner has to score before the corner moves. A small turn then never flips it back and forth. */
const HYSTERESIS = 0.2;
/** A face counts as turned toward the camera when the view direction leans this far onto it. */
const FACING = 0.02;
/** Looking this close to straight up or down, there is no screen-left side to read from the direction. */
const POLE = 0.02;

const CORNERS: readonly Corner[] = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z): Corner => [x as Sign, y as Sign, z as Sign])));

/** How many of the three bars at `corner` run along an edge that a face turned toward the camera touches. The other edges lie behind the blocks. */
function visibleBars(corner: Corner, toward: Point): number {
  const facing = (axis: number) => corner[axis]! * toward[axis]! > FACING;
  return [0, 1, 2].filter((own) => [0, 1, 2].some((other) => other !== own && facing(other))).length;
}

/**
 * The corner of the frame that the three axes meet at, as seen from a camera in the direction `toward` from the
 * cube: the one nearest the camera. Its three bars then all lie on faces the camera sees and end at the outline
 * of the cube, so each title can sit outside the blocks. Face on, where two corners are equally near, the one on
 * the screen's left side wins. `previous` stays unless another corner is clearly nearer, so the corner does not
 * flip back and forth on a small turn. Looking straight up or down, where the screen has no left side to read,
 * the corner keeps its side and only goes to the top or the bottom.
 */
export function chooseCorner(toward: Point, previous?: Corner): Corner {
  const length = Math.hypot(...toward);
  const view: Point = [toward[0] / length, toward[1] / length, toward[2] / length];
  const flat = Math.hypot(view[0], view[2]);
  const seen = (corner: Corner) => visibleBars(corner, view) >= 2;
  if (flat < POLE && previous !== undefined) {
    const upright = ([-1, 1] as const).map((side): Corner => [previous[0], side, previous[2]]).find(seen);
    if (upright !== undefined) return upright;
  }
  const [rightX, rightZ] = flat < POLE ? [1, 0] : [view[2] / flat, -view[0] / flat];
  const score = (corner: Corner) => corner[0] * view[0] + corner[1] * view[1] + corner[2] * view[2] - LEFT_WEIGHT * (corner[0] * rightX + corner[2] * rightZ);
  const among = flat < POLE ? CORNERS.filter((corner) => corner[2] === 1) : CORNERS;
  const best = among.filter(seen).reduce((chosen, corner) => (score(corner) > score(chosen) ? corner : chosen));
  if (previous !== undefined && seen(previous) && score(best) <= score(previous) + HYSTERESIS) return previous;
  return best;
}
