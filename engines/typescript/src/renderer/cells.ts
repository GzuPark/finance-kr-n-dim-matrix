import { Color, Group, InstancedMesh, MeshPhysicalMaterial, Matrix4 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

import type { CubeCell, Point } from '../view/index.ts';
import { TONE_COLOR } from './palette.ts';

/** Cells are one unit apart, so this leaves a visible gap between neighbours. */
export const CELL_EDGE = 0.8;

const HALF = CELL_EDGE / 2;
const BEVEL_RADIUS = 0.07;
const BEVEL_SEGMENTS = 3;

function blockMaterial(): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({ roughness: 0.38, metalness: 0.1, clearcoat: 0.5, clearcoatRoughness: 0.35 });
}

export type BlockCell = CubeCell & { readonly shape: 'block' };

/** The cells that draw a block, in the order of the instances. */
export function blockCells(cells: readonly CubeCell[]): readonly BlockCell[] {
  return cells.filter((cell): cell is BlockCell => cell.shape === 'block');
}

function blocksOf(cells: readonly BlockCell[]): InstancedMesh {
  const mesh = new InstancedMesh(new RoundedBoxGeometry(CELL_EDGE, CELL_EDGE, CELL_EDGE, BEVEL_SEGMENTS, BEVEL_RADIUS), blockMaterial(), cells.length);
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
  const blocks = blockCells(cells);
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
