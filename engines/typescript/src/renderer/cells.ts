import { BoxGeometry, Color, Group, InstancedMesh, MeshLambertMaterial, Matrix4 } from 'three';

import type { CubeCell, Point } from '../view/index.ts';
import { TONE_COLOR } from './palette.ts';

/** Cells are one unit apart, so this leaves a visible gap between neighbours. */
export const CELL_EDGE = 0.8;

const HALF = CELL_EDGE / 2;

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

/** One instanced mesh for every block. A cell without a value draws nothing. */
export function buildCells(cells: readonly CubeCell[]): Group {
  const blocks = cells.filter((cell): cell is CubeCell & { shape: 'block' } => cell.shape === 'block');
  const group = new Group();
  if (blocks.length > 0) group.add(blocksOf(blocks));
  return group;
}

/** The two corners of the box around every cell. */
export function cellExtent(cells: readonly CubeCell[]): readonly Point[] {
  return cells.flatMap(({ at }): Point[] => [
    [at[0] - HALF, at[1] - HALF, at[2] - HALF],
    [at[0] + HALF, at[1] + HALF, at[2] + HALF],
  ]);
}
