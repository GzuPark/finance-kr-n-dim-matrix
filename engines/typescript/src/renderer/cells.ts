import { Color, Group, InstancedBufferAttribute, InstancedMesh, MeshPhysicalMaterial, Matrix4 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

import type { CubeCell, Point } from '../view/index.ts';
import type { Placed } from './motion.ts';
import { TONE_COLOR } from './palette.ts';

/** Cells are one unit apart, so this leaves a visible gap between neighbours. */
export const CELL_EDGE = 0.8;

/** How much of a block shows once it is faint. */
export const FAINT_OPACITY = 0.12;

const HALF = CELL_EDGE / 2;
const BEVEL_RADIUS = 0.07;
const BEVEL_SEGMENTS = 3;

function solidMaterial(): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({ roughness: 0.38, metalness: 0.1, clearcoat: 0.5, clearcoatRoughness: 0.35 });
}

/** A matte material whose opacity is read per instance from the `instanceAlpha` attribute. It writes no depth, so blocks behind a faint one stay visible. */
function faintMaterial(): MeshPhysicalMaterial {
  const material = new MeshPhysicalMaterial({ roughness: 1, metalness: 0, clearcoat: 0, specularIntensity: 0, transparent: true, depthWrite: false });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float instanceAlpha;\nvarying float vInstanceAlpha;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInstanceAlpha = instanceAlpha;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vInstanceAlpha;')
      .replace('#include <opaque_fragment>', 'diffuseColor.a *= vInstanceAlpha;\n#include <opaque_fragment>');
  };
  return material;
}

export type BlockCell = CubeCell & { readonly shape: 'block' };

/** The cells that draw a block, in the order of the instances. */
export function blockCells(cells: readonly CubeCell[]): readonly BlockCell[] {
  return cells.filter((cell): cell is BlockCell => cell.shape === 'block');
}

/** What identifies a cell from one model to the next. */
export const cellKey = ({ account, product, metric }: CubeCell): string => `${account}\u0000${product ?? ''}\u0000${metric}`;

/** Where each block of the model stands and how faint it is. */
export function placedOf(cells: readonly CubeCell[]): Map<string, Placed> {
  return new Map(blockCells(cells).map((cell) => [cellKey(cell), { at: cell.at, fade: cell.dimmed ? 1 : 0 }]));
}

export type Blocks = {
  readonly group: Group;
  readonly solid: InstancedMesh;
  readonly faint: InstancedMesh;
  /**
   * Draws every block where `placed` says. A block with no fade goes to the solid mesh, anything else to the
   * faint one. Returns the blocks of the solid mesh in instance order, the ones a pointer can pick.
   */
  place(placed: ReadonlyMap<string, Placed>): readonly BlockCell[];
};

function meshOf(capacity: number, material: MeshPhysicalMaterial): InstancedMesh {
  const mesh = new InstancedMesh(new RoundedBoxGeometry(CELL_EDGE, CELL_EDGE, CELL_EDGE, BEVEL_SEGMENTS, BEVEL_RADIUS), material, capacity);
  mesh.count = 0;
  // The instances move, so the bounds made from the first ones would cull and raycast wrongly.
  mesh.frustumCulled = false;
  return mesh;
}

/** The blocks of `cells`, in two instanced meshes. Cells that draw nothing take no room. */
export function createBlocks(cells: readonly CubeCell[]): Blocks {
  const all = blockCells(cells);
  const solid = meshOf(all.length, solidMaterial());
  const faint = meshOf(all.length, faintMaterial());
  faint.renderOrder = 1;
  const alpha = new InstancedBufferAttribute(new Float32Array(all.length), 1);
  faint.geometry.setAttribute('instanceAlpha', alpha);
  const group = new Group();
  if (all.length > 0) group.add(solid, faint);
  const matrix = new Matrix4();
  const color = new Color();
  return {
    group,
    solid,
    faint,
    place(placed) {
      const picked: BlockCell[] = [];
      let faintCount = 0;
      for (const cell of all) {
        const item = placed.get(cellKey(cell));
        if (item === undefined) continue;
        matrix.makeTranslation(...item.at);
        color.setHex(TONE_COLOR[cell.tone]);
        if (item.fade <= 0) {
          solid.setMatrixAt(picked.length, matrix);
          solid.setColorAt(picked.length, color);
          picked.push(cell);
        } else {
          faint.setMatrixAt(faintCount, matrix);
          faint.setColorAt(faintCount, color);
          alpha.setX(faintCount, 1 + (FAINT_OPACITY - 1) * Math.min(1, item.fade));
          faintCount += 1;
        }
      }
      solid.count = picked.length;
      faint.count = faintCount;
      for (const mesh of [solid, faint]) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor !== null) mesh.instanceColor.needsUpdate = true;
        mesh.boundingSphere = null;
      }
      alpha.needsUpdate = true;
      return picked;
    },
  };
}

/** The two corners of the box around every cell. */
export function cellExtent(cells: readonly CubeCell[]): readonly Point[] {
  return cells.flatMap(({ at }): Point[] => [
    [at[0] - HALF, at[1] - HALF, at[2] - HALF],
    [at[0] + HALF, at[1] + HALF, at[2] + HALF],
  ]);
}
