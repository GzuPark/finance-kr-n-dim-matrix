import { CanvasTexture, Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';

import type { AxisEdge, CubeAxis, Point } from '../view/index.ts';
import { CELL_EDGE } from './cells.ts';
import { projectDiscs } from './overlap.ts';
import type { DiscPool } from './overlap.ts';
import { chooseEdge, edgeRank, fitEdge } from './placement.ts';
import type { Placed } from './placement.ts';

/** World height of the title sprite. The text fills about seven tenths of it. */
const TITLE_HEIGHT = 0.5;
const CANVAS_HEIGHT = 80;
const FONT_SIZE = 56;
const PADDING = 12;
const FONT = `${FONT_SIZE}px "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", system-ui, sans-serif`;

/** Half the thickness of an axis line. */
const LINE_RADIUS = 0.025;
/** World distance from the line to the nearest edge of its title, and the least clear space around the line. */
const TITLE_GAP = 0.18;
const TITLE_CLEARANCE = 0.1;

/** How far a block reaches from its centre on the screen, a little beyond the half diagonal of one face. */
const BLOCK_REACH = CELL_EDGE * 0.75;

const UP = new Vector3(0, 1, 0);

function drawText(text: string, color: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (context === null) return canvas;
  context.font = FONT;
  canvas.width = Math.ceil(context.measureText(text).width) + PADDING * 2;
  canvas.height = CANVAS_HEIGHT;
  context.font = FONT;
  context.fillStyle = color;
  context.textBaseline = 'middle';
  context.fillText(text, PADDING, CANVAS_HEIGHT / 2);
  return canvas;
}

function titleOf(text: string, color: string): { readonly sprite: Sprite; readonly width: number } {
  const canvas = drawText(text, color);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const sprite = new Sprite(new SpriteMaterial({ map: texture, transparent: true, toneMapped: false }));
  const width = (TITLE_HEIGHT * canvas.width) / canvas.height;
  sprite.scale.set(width, TITLE_HEIGHT, 1);
  return { sprite, width };
}

/** A line of `length` along +y from the origin. It is turned and moved onto an edge by `lay`. */
function lineOf(length: number, color: string): Mesh {
  const mesh = new Mesh(new CylinderGeometry(LINE_RADIUS, LINE_RADIUS, length, 8), new MeshBasicMaterial({ color: new Color(color), toneMapped: false }));
  mesh.geometry.translate(0, length / 2, 0);
  return mesh;
}

const lengthOf = ({ from, to }: AxisEdge): number => Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);

function lay(line: Mesh, { from, to }: AxisEdge): void {
  line.position.set(...from);
  line.quaternion.setFromUnitVectors(UP, new Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2]).normalize());
}

export type Axes = {
  readonly group: Group;
  /** The ends of every axis's first line and room for its title, which the start view fits. */
  readonly extent: readonly Point[];
  /**
   * Puts each line and title on one edge, as `camera` sees it. An axis takes the edge where its line and its
   * title both stay off the blocks and off the earlier axes, and keeps its edge until another scores higher.
   * The line always shows. A title that has no clear spot on its edge is hidden. Call before every render.
   */
  face(camera: PerspectiveCamera): void;
};

type Built = { readonly axis: CubeAxis; readonly line: Mesh; readonly sprite: Sprite; readonly width: number; previous: number | undefined };

const back = new Vector3();
const right = new Vector3();
const up = new Vector3();

/**
 * One line and one title per axis. `blocks` are the centres of the blocks a title or line must not cover, and
 * `color` is the theme's text colour. `solid` are the blocks among them that are not faint, which a line stays
 * off first when it cannot stay off all.
 */
export function buildAxes(axes: readonly CubeAxis[], blocks: readonly Point[], color: string, solid: readonly Point[] = blocks): Axes {
  const group = new Group();
  const pool: DiscPool = [];
  const solidPool: DiscPool = [];
  const built: Built[] = axes.map((axis) => {
    const line = lineOf(lengthOf(axis.edges[0]), color);
    const { sprite, width } = titleOf(axis.text, color);
    group.add(line, sprite);
    return { axis, line, sprite, width, previous: undefined };
  });
  return {
    group,
    extent: built.flatMap(({ axis, width }) => {
      const { from, to, away } = axis.edges[0];
      const reach = TITLE_GAP + (away[1] === 0 ? width : TITLE_HEIGHT);
      return [from, to, [(from[0] + to[0]) / 2 + away[0] * reach, (from[1] + to[1]) / 2 + away[1] * reach, (from[2] + to[2]) / 2 + away[2] * reach] satisfies Point];
    }),
    face(camera) {
      camera.updateMatrixWorld();
      camera.matrixWorld.extractBasis(right, up, back);
      const count = projectDiscs(blocks, BLOCK_REACH, camera, pool);
      const solidCount = solid === blocks ? count : projectDiscs(solid, BLOCK_REACH, camera, solidPool);
      const placed: Placed = { lines: [], boxes: [] };
      for (const item of built) {
        const { axis, line, sprite, width } = item;
        const sizes = { title: { width, height: TITLE_HEIGHT }, gap: TITLE_GAP, clearance: TITLE_CLEARANCE, lineReach: LINE_RADIUS };
        const fits = axis.edges.map((edge) => fitEdge(edge, sizes, camera, pool, count, placed));
        const solidFits = solid === blocks ? fits : axis.edges.map((edge) => fitEdge(edge, sizes, camera, solidPool, solidCount, placed));
        const chosen = chooseEdge(fits.map(({ score, spot }, index) => edgeRank(score, solidFits[index]!.score, spot !== undefined)), item.previous);
        item.previous = chosen;
        const edge = axis.edges[chosen]!;
        const fit = fits[chosen]!;
        lay(line, edge);
        if (fit.segment !== undefined) placed.lines.push({ segment: fit.segment, halfThickness: LINE_RADIUS * fit.scale });
        sprite.visible = fit.spot !== undefined;
        if (!sprite.visible || fit.spot === undefined) continue;
        placed.boxes.push(fit.spot.box);
        const dx = (fit.spot.pivot[0] - fit.middle[0]) / fit.scale;
        const dy = (fit.spot.pivot[1] - fit.middle[1]) / fit.scale;
        const point = [(edge.from[0] + edge.to[0]) / 2, (edge.from[1] + edge.to[1]) / 2, (edge.from[2] + edge.to[2]) / 2] as const;
        sprite.position.set(point[0] + right.x * dx + up.x * dy, point[1] + right.y * dx + up.y * dy, point[2] + right.z * dx + up.z * dy);
        sprite.center.set(...fit.spot.center);
      }
    },
  };
}
