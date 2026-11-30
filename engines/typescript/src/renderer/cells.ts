import {
  BoxGeometry,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  MeshLambertMaterial,
  Matrix4,
} from 'three';

import type { CubeCell, Point } from '../view/index.ts';
import { FRAME_COLOR, FRAME_OPACITY, TONE_COLOR } from './palette.ts';

/** Cells are one unit apart, so this leaves a visible gap between neighbours. */
export const CELL_EDGE = 0.8;

const HALF = CELL_EDGE / 2;
const CORNERS = [-HALF, HALF];
/** The twelve edges of a box, as pairs of corner indexes (bit 0 is x, bit 1 is y, bit 2 is z). */
const EDGES = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];

function corner(index: number): readonly [number, number, number] {
  return [CORNERS[index & 1] ?? 0, CORNERS[(index >> 1) & 1] ?? 0, CORNERS[(index >> 2) & 1] ?? 0];
}

function blocksOf(cells: readonly (CubeCell & { shape: 'block' })[]): InstancedMesh {
  const mesh = new InstancedMesh(new BoxGeometry(CELL_EDGE, CELL_EDGE, CELL_EDGE), new MeshLambertMaterial(), cells.length);
  const matrix = new Matrix4();
  const color = new Color();
  cells.forEach((cell, index) => {
    mesh.setMatrixAt(index, matrix.makeTranslation(...cell.at));
    mesh.setColorAt(index, color.setHex(TONE_COLOR[cell.tone]));
  });
  return mesh;
}

function framesOf(cells: readonly CubeCell[]): LineSegments {
  const positions = cells.flatMap(({ at }) => EDGES.flatMap((index) => corner(index).map((offset, axis) => offset + at[axis]!)));
  const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3));
  return new LineSegments(geometry, new LineBasicMaterial({ color: FRAME_COLOR, transparent: true, opacity: FRAME_OPACITY }));
}

/** One instanced mesh for every block and one line set for every frame. */
export function buildCells(cells: readonly CubeCell[]): Group {
  const blocks = cells.filter((cell): cell is CubeCell & { shape: 'block' } => cell.shape === 'block');
  const frames = cells.filter((cell) => cell.shape === 'frame');
  const group = new Group();
  if (blocks.length > 0) group.add(blocksOf(blocks));
  if (frames.length > 0) group.add(framesOf(frames));
  return group;
}

/** The two corners of the box around every cell. */
export function cellExtent(cells: readonly CubeCell[]): readonly Point[] {
  return cells.flatMap(({ at }): Point[] => [
    [at[0] - HALF, at[1] - HALF, at[2] - HALF],
    [at[0] + HALF, at[1] + HALF, at[2] + HALF],
  ]);
}
