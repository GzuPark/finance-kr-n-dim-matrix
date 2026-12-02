import { Color, Group, InstancedBufferAttribute, InstancedMesh, MeshPhysicalMaterial, Matrix4 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

import type { CellRef, CubeCell, CubeView, Point } from '../view/index.ts';
import { GONE_FADE } from './motion.ts';
import type { Placed } from './motion.ts';
import { TONE_COLOR } from './palette.ts';

/** Cells are one unit apart, so this leaves a visible gap between neighbours. */
export const CELL_EDGE = 0.8;

/** How much of a block shows once it is faint. */
export const FAINT_OPACITY = 0.12;

/** Between `FAINT_FADE` and `GONE_FADE`, a block is fainter than faint. */
const FAINT_FADE = 1;

/** How much of a block shows at `fade`: all of it at 0, `FAINT_OPACITY` at 1 and nothing at `GONE_FADE`. */
export const opacityAt = (fade: number): number =>
  fade <= FAINT_FADE ? 1 + (FAINT_OPACITY - 1) * Math.max(0, fade) : FAINT_OPACITY * Math.max(0, (GONE_FADE - fade) / (GONE_FADE - FAINT_FADE));

const HALF = CELL_EDGE / 2;
/** How much a block's edges and corners are rounded. */
export const BEVEL_RADIUS = 0.07;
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

/** The cell's coordinates alone, which stay true when a later model marks another cell as selected. */
export const refOf = ({ account, product, metric }: CubeCell): CellRef => ({ account, ...(product !== undefined && { product }), metric });

/** What identifies a cell from one model to the next. */
export const cellKey = ({ account, product, metric }: CubeCell): string => `${account}\u0000${product ?? ''}\u0000${metric}`;

/**
 * Where each cell of the model stands and how faint its block is. The dimmed blocks stay faint behind a slice and go
 * in the front view, where they would show through the labels. An empty cell draws nothing but has its place too, so
 * an outline on it goes with it through a movement, whenever it is selected.
 */
export function placedOf(cells: readonly CubeCell[], mode: CubeView['mode']): Map<string, Placed> {
  const dimmed = mode === 'front' ? GONE_FADE : FAINT_FADE;
  return new Map(cells.map((cell) => [cellKey(cell), { at: cell.at, fade: cell.shape === 'empty' ? GONE_FADE : cell.dimmed ? dimmed : 0 }]));
}

export type Blocks = {
  readonly group: Group;
  /** The blocks it can draw, in the order of the instances. */
  readonly cells: readonly BlockCell[];
  readonly solid: InstancedMesh;
  readonly faint: InstancedMesh;
  /**
   * Draws every block where `placed` says. A block with no fade goes to the solid mesh, one that has not gone to the
   * faint one, and a gone block is not drawn. Returns the blocks of the solid mesh in instance order, the ones a pointer can pick.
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
    cells: all,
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
        } else if (item.fade < GONE_FADE) {
          faint.setMatrixAt(faintCount, matrix);
          faint.setColorAt(faintCount, color);
          alpha.setX(faintCount, opacityAt(item.fade));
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
