import { BoxGeometry, Color, EdgesGeometry, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4 } from 'three';

import { CELL_EDGE } from './cells.ts';

/** How far a lit block moves towards white. */
const LIGHTEN = 0.5;
const OUTLINE_EDGE = CELL_EDGE * 1.12;

export type Highlight = {
  /** Hangs in the scene next to the blocks. Hidden until a block is lit. */
  readonly outline: LineSegments;
  /** Lights block `index` of `mesh` and puts the outline round it. `undefined` puts the lit block back. */
  light(mesh: InstancedMesh | undefined, index: number | undefined): void;
};

/** `color` is the outline colour. */
export function createHighlight(color: string): Highlight {
  const outline = new LineSegments(new EdgesGeometry(new BoxGeometry(OUTLINE_EDGE, OUTLINE_EDGE, OUTLINE_EDGE)), new LineBasicMaterial({ color: new Color(color), toneMapped: false }));
  outline.visible = false;
  const original = new Color();
  const matrix = new Matrix4();
  let lit: { readonly mesh: InstancedMesh; readonly index: number } | undefined;
  return {
    outline,
    light(mesh, index) {
      if (lit !== undefined) {
        lit.mesh.setColorAt(lit.index, original);
        if (lit.mesh.instanceColor !== null) lit.mesh.instanceColor.needsUpdate = true;
        lit = undefined;
      }
      outline.visible = mesh !== undefined && index !== undefined;
      if (mesh === undefined || index === undefined) return;
      mesh.getColorAt(index, original);
      mesh.setColorAt(index, new Color().copy(original).lerp(new Color(0xffffff), LIGHTEN));
      if (mesh.instanceColor !== null) mesh.instanceColor.needsUpdate = true;
      mesh.getMatrixAt(index, matrix);
      outline.position.setFromMatrixPosition(matrix);
      lit = { mesh, index };
    },
  };
}

/**
 * What the hover listener hears after the block under the pointer is looked up again, from `previous` to `next`.
 * A pointer move over a block always tells it, since the position changed. A new view without a move, such as
 * a frame of auto-rotate, tells it only when the block changed. Leaving a block tells it there is none.
 */
export function hoverNotice(previous: number | undefined, next: number | undefined, pointerMoved: boolean): 'hit' | 'none' | 'silent' {
  if (next === undefined) return previous === undefined ? 'silent' : 'none';
  return pointerMoved || next !== previous ? 'hit' : 'silent';
}
