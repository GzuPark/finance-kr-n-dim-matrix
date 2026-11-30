import { Group, Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';

import type { CubeFrame, Point } from '../view/index.ts';
import { buildBracket } from './bracket.ts';
import { chooseCorner } from './corner.ts';
import type { Corner } from './corner.ts';
import { buildFrame } from './frame.ts';
import { THEME_COLORS } from './palette.ts';
import type { Theme } from './palette.ts';

export type Axes = {
  readonly group: Group;
  /** The points the start view has to fit: the corners of the frame. */
  readonly extent: readonly Point[];
  /** The corner the three axes met at when last faced. `undefined` before the first. */
  readonly corner: Corner | undefined;
  /** Puts the three axes at the corner `camera` calls for. Call before every render. */
  face(camera: PerspectiveCamera): void;
};

const back = new Vector3();
const right = new Vector3();
const up = new Vector3();

/**
 * The frame around the blocks, and three bars along its edges that meet at one corner. `previous` is the corner
 * of the drawing this one replaces, so a new model does not move the corner by itself.
 */
export function buildAxes(frame: CubeFrame | undefined, theme: Theme, previous?: Corner): Axes {
  const group = new Group();
  if (frame === undefined) return { group, extent: [], corner: undefined, face: () => undefined };
  const { label, axes: look } = THEME_COLORS[theme];
  const bracket = buildBracket(frame, theme, label, look.bar);
  group.add(buildFrame(frame, label, look.frame.opacity), bracket.group);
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
    },
  };
}
