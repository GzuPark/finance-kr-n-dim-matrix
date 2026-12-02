import { Group, Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';

import type { CubeAxis, CubeFrame, Point } from '../view/index.ts';
import { bracketBars, buildBracket } from './bracket.ts';
import { START_DIRECTION } from './camera.ts';
import { chooseCorner } from './corner.ts';
import type { Corner } from './corner.ts';
import { buildFrame } from './frame.ts';
import { projectDiscs, toScreen } from './overlap.ts';
import type { DiscPool, ScreenPoint } from './overlap.ts';
import { THEME_COLORS } from './palette.ts';
import type { Theme } from './palette.ts';
import { buildPill } from './pill.ts';
import { boxesOverlap, boxTouchesDisc, outwardOf, PILL_HEIGHT, placePill } from './pill-spot.ts';
import type { ScreenBox } from './pill-spot.ts';

/** World distance from the end of a bar to its pill, and how much further out the pill may be pushed to clear a block. */
const PILL_GAP = 0.12;
const PILL_PUSH = 1.4;
/** The least space kept between two pills, in world units. */
const PILL_CLEARANCE = 0.1;
/** A bar shorter than this on the screen, in world units, is seen end on. */
const END_ON = 0.25;
/**
 * How far a block reaches from its centre on the screen, in cells: a little beyond its outline seen along a diagonal,
 * 0.33 × √3 + 0.07 ≈ 0.64 for a box 0.8 on a side rounded by 0.07. The Rust engine keeps the same reach.
 */
const BLOCK_REACH = 0.65;

export type Axes = {
  readonly group: Group;
  /** The points the start view has to fit: the corners of the frame and of the pills at the start view. */
  readonly extent: readonly Point[];
  /** The corner the three axes met at when last faced. `undefined` before the first. */
  readonly corner: Corner | undefined;
  /**
   * Puts the three axes at the corner `camera` calls for and a pill past the end of each. A pill that would sit on
   * a block is pushed out along its bar, and hidden when that does not clear it. Call before every render.
   */
  face(camera: PerspectiveCamera): void;
};

/** The pills may come out this much larger than the middle of the cube's pill, when the corner they sit at is nearer the camera. */
const PILL_ROOM = 1.15;

/**
 * The corners of the three pills as the start view puts them, so that the start view fits them. They are placed on
 * the plane across the view with no perspective, as `face` places them on the screen, and without a push.
 */
function pillExtent(frame: CubeFrame, widths: readonly number[]): Point[] {
  const toward = new Vector3(...START_DIRECTION).normalize();
  const across = new Vector3(0, 1, 0).cross(toward).normalize();
  const high = toward.clone().cross(across);
  const flat = (point: Point): ScreenPoint => [across.x * point[0] + across.y * point[1] + across.z * point[2], high.x * point[0] + high.y * point[1] + high.z * point[2]];
  const centre = flat([(frame.min[0] + frame.max[0]) / 2, (frame.min[1] + frame.max[1]) / 2, (frame.min[2] + frame.max[2]) / 2]);
  return bracketBars(frame, chooseCorner(START_DIRECTION)).flatMap(({ from, to }, index) => {
    const tip = flat(to);
    const outward = outwardOf(flat(from), tip, centre, END_ON);
    const size = { width: (widths[index] ?? 0) * PILL_ROOM, height: PILL_HEIGHT * PILL_ROOM };
    const spot = outward === undefined ? undefined : placePill(tip, outward, size, { gap: PILL_GAP, push: 0 });
    if (spot === undefined) return [];
    const { minX, minY, maxX, maxY } = spot.box;
    return [minX, maxX].flatMap((x) =>
      [minY, maxY].map((y): Point => {
        const point = new Vector3(...to).addScaledVector(across, x - tip[0]).addScaledVector(high, y - tip[1]);
        return [point.x, point.y, point.z];
      }),
    );
  });
}

const back = new Vector3();
const right = new Vector3();
const up = new Vector3();
const hub = new Vector3();
const end = new Vector3();

/**
 * The frame around the blocks, three bars along its edges that meet at one corner, and a title pill at the far end
 * of each bar. `blocks` are the centres of the blocks a pill must not sit on. `previous` is the corner of the
 * drawing this one replaces, so a new model does not move the corner by itself.
 */
export function buildAxes(axes: readonly CubeAxis[], frame: CubeFrame | undefined, blocks: readonly Point[], theme: Theme, previous?: Corner): Axes {
  const group = new Group();
  if (frame === undefined) return { group, extent: [], corner: undefined, face: () => undefined };
  const { label, axes: look } = THEME_COLORS[theme];
  const bracket = buildBracket(frame, theme, label, look.bar);
  const pills = axes.map(({ text }) => buildPill(text, theme));
  group.add(buildFrame(frame, label, look.frame.opacity), bracket.group, ...pills.map(({ sprite }) => sprite));
  const pool: DiscPool = [];
  const middle = new Vector3((frame.min[0] + frame.max[0]) / 2, (frame.min[1] + frame.max[1]) / 2, (frame.min[2] + frame.max[2]) / 2);
  let corner = previous;
  return {
    group,
    extent: [frame.min, frame.max, ...pillExtent(frame, pills.map(({ width }) => width))],
    get corner() {
      return corner;
    },
    face(camera) {
      camera.updateMatrixWorld();
      camera.matrixWorld.extractBasis(right, up, back);
      corner = chooseCorner([back.x, back.y, back.z], corner);
      bracket.place(corner);
      const count = projectDiscs(blocks, BLOCK_REACH, camera, pool);
      hub.copy(middle);
      const reference = camera.position.distanceTo(hub);
      const centre: [number, number] = [0, 0];
      const taken: ScreenBox[] = [];
      toScreen([middle.x, middle.y, middle.z], camera, centre);
      bracketBars(frame, corner).forEach(({ from, to }, index) => {
        const pill = pills[index];
        if (pill === undefined) return;
        const start: [number, number] = [0, 0];
        const finish: [number, number] = [0, 0];
        end.set(...to);
        // Scaled by its distance from the camera, so the three pills look as big as one at the middle of the cube.
        const growth = camera.position.distanceTo(end) / reference;
        pill.sprite.scale.set(pill.width * growth, PILL_HEIGHT * growth, 1);
        const unit = toScreen(to, camera, finish);
        const startUnit = toScreen(from, camera, start);
        const outward = unit === undefined || startUnit === undefined ? undefined : outwardOf(start, finish, centre, END_ON * unit);
        const margin = PILL_CLEARANCE * (unit ?? 0);
        const size = { width: pill.width * growth * (unit ?? 0), height: PILL_HEIGHT * growth * (unit ?? 0) };
        const blocked = (box: ScreenBox): boolean => {
          for (let disc = 0; disc < count; disc += 1) if (boxTouchesDisc(box, pool[disc]!)) return true;
          return taken.some((other) => boxesOverlap(box, other, margin));
        };
        const spot = outward === undefined || unit === undefined ? undefined : placePill(finish, outward, size, { gap: PILL_GAP * growth * unit, push: PILL_PUSH * growth * unit }, blocked);
        pill.sprite.visible = spot !== undefined;
        if (spot === undefined || unit === undefined) return;
        taken.push(spot.box);
        const [dx, dy] = [(spot.pivot[0] - finish[0]) / unit, (spot.pivot[1] - finish[1]) / unit];
        pill.sprite.position.set(end.x + right.x * dx + up.x * dy, end.y + right.y * dx + up.y * dy, end.z + right.z * dx + up.z * dy);
        pill.sprite.center.set(...spot.center);
      });
    },
  };
}
