import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, LineBasicMaterial, LineSegments } from 'three';

import type { CubeCell } from '../view/index.ts';
import { CELL_EDGE, markKey, opacityAt } from './cells.ts';
import { GONE_FADE } from './motion.ts';
import type { Placed } from './motion.ts';

/** Outside the block and outside the hover outline, and still inside the gap to the next cell's outline. */
export const MARK_EDGE = CELL_EDGE * 1.18;

/** A line is one pixel wide, so the outline is drawn as boxes a hair apart, which reads as a thicker line. */
const LAYERS = [-0.006, 0, 0.006];

/** How much of an outline shows once its cell is faint. */
export const MARK_FAINT = 0.3;

const cornersAt = (half: number): readonly (readonly [number, number, number])[] => [
  [-half, -half, -half],
  [half, -half, -half],
  [half, half, -half],
  [-half, half, -half],
  [-half, -half, half],
  [half, -half, half],
  [half, half, half],
  [-half, half, half],
];
const BOXES = LAYERS.map((layer) => cornersAt(MARK_EDGE / 2 + layer));
const EDGES: readonly (readonly [number, number])[] = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];
const VERTICES = EDGES.length * 2 * LAYERS.length;

export type Marks = {
  /** One object for every outline. Hangs in the scene next to the blocks. */
  readonly lines: LineSegments;
  /** Draws an outline for each cell that `placed` has an outline entry for and that is not gone. */
  place(placed: ReadonlyMap<string, Placed>): void;
};

/** An outline box for each of `cells`, drawn by `place` for the ones that are changed. `color` is the changed colour. */
export function createMarks(cells: readonly CubeCell[], color: string): Marks {
  const keys = cells.map(markKey);
  const position = new BufferAttribute(new Float32Array(cells.length * VERTICES * 3), 3).setUsage(DynamicDrawUsage);
  const alpha = new BufferAttribute(new Float32Array(cells.length * VERTICES), 1).setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('markAlpha', alpha);
  geometry.setDrawRange(0, 0);
  const material = new LineBasicMaterial({ color: new Color(color), transparent: true, depthWrite: false, toneMapped: false });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float markAlpha;\nvarying float vMarkAlpha;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMarkAlpha = markAlpha;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vMarkAlpha;')
      .replace('#include <opaque_fragment>', 'diffuseColor.a *= vMarkAlpha;\n#include <opaque_fragment>');
  };
  const lines = new LineSegments(geometry, material);
  lines.frustumCulled = false;
  lines.renderOrder = 1;
  return {
    lines,
    place(placed) {
      let count = 0;
      keys.forEach((key) => {
        const item = placed.get(key);
        if (item === undefined || item.fade >= GONE_FADE) return;
        const opacity = opacityAt(item.fade, MARK_FAINT);
        for (const corners of BOXES) {
          for (const [from, to] of EDGES) {
            for (const corner of [corners[from]!, corners[to]!]) {
              position.setXYZ(count, item.at[0] + corner[0], item.at[1] + corner[1], item.at[2] + corner[2]);
              alpha.setX(count, opacity);
              count += 1;
            }
          }
        }
      });
      geometry.setDrawRange(0, count);
      position.needsUpdate = true;
      alpha.needsUpdate = true;
    },
  };
}
