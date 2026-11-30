import { Color, Group, InstancedBufferAttribute, InstancedMesh, MeshPhysicalMaterial, Matrix4 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

import type { CubeCell, CubeView, Point } from '../view/index.ts';
import { GONE_FADE } from './motion.ts';
import type { Placed } from './motion.ts';
import { TONE_COLOR } from './palette.ts';

/** Cells are one unit apart, so this leaves a visible gap between neighbours. */
export const CELL_EDGE = 0.8;

/** How much of a block shows once it is faint. */
export const FAINT_OPACITY = 0.12;

/** Between `FAINT_FADE` and `GONE_FADE`, a block is fainter than faint. */
const FAINT_FADE = 1;

/** How much of a block shows at `fade`: all of it at 0, `faint` at 1 and nothing at `GONE_FADE`. */
export const opacityAt = (fade: number, faint: number = FAINT_OPACITY): number =>
  fade <= FAINT_FADE ? 1 + (faint - 1) * Math.max(0, fade) : faint * Math.max(0, (GONE_FADE - fade) / (GONE_FADE - FAINT_FADE));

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

/** What identifies the outline of a cell in a frame. A cell with no value has an outline and no block, so the two are placed apart. */
export const markKey = (cell: CubeCell): string => `mark\u0000${cellKey(cell)}`;

/**
 * Where each block of the model stands and how faint it is, and the same for the outline of each changed cell, empty or not.
 * The dimmed ones stay faint behind a slice and go in the front view, where they would show through the labels.
 */
export function placedOf(cells: readonly CubeCell[], mode: CubeView['mode']): Map<string, Placed> {
  const dimmed = mode === 'front' ? GONE_FADE : FAINT_FADE;
  const placed = new Map<string, Placed>();
  for (const cell of cells) {
    const item = { at: cell.at, fade: cell.dimmed ? dimmed : 0 };
    if (cell.shape === 'block') placed.set(cellKey(cell), item);
    if (cell.changed) placed.set(markKey(cell), item);
  }
  return placed;
}

export type Blocks = {
  readonly group: Group;
  /** Every cell it was made for, empty ones too, since a cell can get a value without the meshes being made again. */
  readonly cells: readonly CubeCell[];
  readonly solid: InstancedMesh;
  readonly faint: InstancedMesh;
  /**
   * Draws every block where `placed` says. A block with no fade goes to the solid mesh, one that has not gone to the
   * faint one, and a gone block is not drawn. A cell with no value is not drawn whatever `placed` says. Returns the
   * blocks of the solid mesh in instance order, the ones a pointer can pick.
   */
  place(placed: ReadonlyMap<string, Placed>): readonly BlockCell[];
  /** Takes the new state of the cells it was made for, matched by `cellKey`. Draws nothing until `place`. */
  update(next: readonly CubeCell[]): void;
};

function meshOf(capacity: number, material: MeshPhysicalMaterial): InstancedMesh {
  const mesh = new InstancedMesh(new RoundedBoxGeometry(CELL_EDGE, CELL_EDGE, CELL_EDGE, BEVEL_SEGMENTS, BEVEL_RADIUS), material, capacity);
  mesh.count = 0;
  // The instances move, so the bounds made from the first ones would cull and raycast wrongly.
  mesh.frustumCulled = false;
  return mesh;
}

/** The blocks of `cells`, in two instanced meshes with room for every cell. */
export function createBlocks(cells: readonly CubeCell[]): Blocks {
  let all = cells;
  const solid = meshOf(all.length, solidMaterial());
  const faint = meshOf(all.length, faintMaterial());
  faint.renderOrder = 1;
  const alpha = new InstancedBufferAttribute(new Float32Array(all.length), 1);
  faint.geometry.setAttribute('instanceAlpha', alpha);
  const group = new Group();
  const attach = (): void => {
    if (group.children.length === 0 && all.some(({ shape }) => shape === 'block')) group.add(solid, faint);
  };
  attach();
  const matrix = new Matrix4();
  const color = new Color();
  return {
    group,
    get cells() {
      return all;
    },
    solid,
    faint,
    update(next) {
      const byKey = new Map(next.map((cell) => [cellKey(cell), cell]));
      all = all.map((cell) => byKey.get(cellKey(cell)) ?? cell);
      attach();
    },
    place(placed) {
      const picked: BlockCell[] = [];
      let faintCount = 0;
      for (const cell of all) {
        if (cell.shape !== 'block') continue;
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
