import { BoxGeometry, Color, EdgesGeometry, Group, LineBasicMaterial, LineSegments } from 'three';

import type { CubeCell, CubeModel, Point } from '../view/index.ts';
import { CELL_EDGE, cellKey } from './cells.ts';
import type { Placed } from './motion.ts';

/** Boxes one inside the other, so the line reads thick (a WebGL line is one pixel wide) and not like the hover outline, which is a single box. */
const OUTLINE_EDGES = [1.12, 1.17, 1.22, 1.27, 1.32].map((scale) => CELL_EDGE * scale);

export type Selection = {
  /** Hangs in the scene. Hidden while no cell is selected. */
  readonly outline: Group;
  /** The cell to outline, or `undefined` for none. It stands where the cell is until `follow` says otherwise. */
  select(cell: CubeCell | undefined): void;
  /** Moves the outline to where `placed` has the selected cell, so it goes with the cell through a movement. */
  follow(placed: ReadonlyMap<string, Placed>): void;
};

/** `color` is the outline colour. */
export function createSelection(color: string): Selection {
  // Not depth tested, so the selected cell can be found even when blocks in front hide it.
  // Not depth tested, so the selected cell can be found even when blocks in front hide it.
  const material = new LineBasicMaterial({ color: new Color(color), toneMapped: false, depthTest: false });
  const outline = new Group();
  for (const edge of OUTLINE_EDGES) {
    const lines = new LineSegments(new EdgesGeometry(new BoxGeometry(edge, edge, edge)), material);
    lines.renderOrder = 2;
    outline.add(lines);
  }
  outline.visible = false;
  let selected: { readonly key: string; readonly at: Point } | undefined;
  return {
    outline,
    select(cell) {
      selected = cell === undefined ? undefined : { key: cellKey(cell), at: cell.at };
      outline.visible = selected !== undefined;
    },
    follow(placed) {
      if (selected === undefined) return;
      outline.position.set(...(placed.get(selected.key)?.at ?? selected.at));
    },
  };
}

const withoutSelection = (model: CubeModel): string => JSON.stringify({ ...model, cells: model.cells.map((cell) => ({ ...cell, selected: false })) });

/** Whether `next` draws what `before` draws and only marks another cell as selected, so the drawing can stay as it is. */
export const onlySelectionDiffers = (before: CubeModel, next: CubeModel): boolean => withoutSelection(before) === withoutSelection(next);
