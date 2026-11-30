import { Group, Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';

import type { CubeAxis, CubeFrame, Point } from '../view/index.ts';
import { bracketBars, buildBracket } from './bracket.ts';
import { CELL_EDGE } from './cells.ts';
import { chooseCorner } from './corner.ts';
import type { Corner } from './corner.ts';
import { buildFrame } from './frame.ts';
import { projectDiscs, toScreen } from './overlap.ts';
import type { DiscPool } from './overlap.ts';
import { THEME_COLORS } from './palette.ts';
import type { Theme } from './palette.ts';
import { buildPill } from './pill.ts';
import { outwardOf, PILL_HEIGHT, placePill } from './pill-spot.ts';
import { boxesOverlap, boxTouchesDisc } from './title.ts';
import type { ScreenBox } from './title.ts';

/** World distance from the end of a bar to its pill, and how much further out the pill may be pushed to clear a block. */
const PILL_GAP = 0.12;
const PILL_PUSH = 0.9;
/** The least space kept between two pills, in world units. */
const PILL_CLEARANCE = 0.1;
/** A bar shorter than this on the screen, in world units, is seen end on. */
const END_ON = 0.25;
/** How far a block reaches from its centre on the screen, a little beyond the half diagonal of one face. */
const BLOCK_REACH = CELL_EDGE * 0.75;

export type Axes = {
  readonly group: Group;
  /** The points the start view has to fit: the corners of the frame. */
  readonly extent: readonly Point[];
  /** The corner the three axes met at when last faced. `undefined` before the first. */
  readonly corner: Corner | undefined;
  /**
   * Puts the three axes at the corner `camera` calls for and a pill past the end of each. A pill that would sit on
   * a block is pushed out along its bar, and hidden when that does not clear it. Call before every render.
   */
  face(camera: PerspectiveCamera): void;
};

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
    extent: [frame.min, frame.max],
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
