import { Raycaster, Vector2 } from 'three';
import type { PerspectiveCamera } from 'three';

import type { Blocks, BlockCell } from './cells.ts';
import { hoverNotice } from './highlight.ts';
import type { Highlight } from './highlight.ts';
import type { Hit } from './renderer.ts';

/** What the pointer wiring reads from the renderer, each time it asks. */
export type HoverSource = {
  readonly blocks: () => Blocks | undefined;
  /** The blocks of the solid mesh in instance order. */
  readonly pickable: () => readonly BlockCell[];
  readonly highlight: () => Highlight | undefined;
  /** No hover while the blocks are moving. */
  readonly moving: () => boolean;
  readonly render: () => void;
};

export type Hover = {
  /** Lights the block under the pointer and tells the listener. Draws only when the block changed. */
  update(pointerMoved: boolean): void;
  /** Puts out the lit block and tells the listener there is none, but keeps where the pointer is, so `update` can find the block under it again. */
  hide(): void;
  /** Like `hide`, and forgets the pointer too. */
  clear(): void;
  onHover(listener: (hit: Hit | undefined) => void): void;
  /** The solid block under the point (CSS pixels from the canvas's top-left), or `undefined` when there is none or the blocks are moving. */
  cellAt(x: number, y: number): BlockCell | undefined;
  /** Whether a dimmed block is under the point. */
  ghostAt(x: number, y: number): boolean;
  /** Stops listening to the canvas and lets go of the listener. */
  dispose(): void;
};

export function createHover(canvas: HTMLCanvasElement, camera: PerspectiveCamera, source: HoverSource): Hover {
  const raycaster = new Raycaster();
  const ndc = new Vector2();
  let hovered: number | undefined;
  let pointer: { readonly x: number; readonly y: number } | undefined;
  let listener: ((hit: Hit | undefined) => void) | undefined;

  const pick = (x: number, y: number, mesh: 'solid' | 'faint' = 'solid'): number | undefined => {
    const blocks = source.blocks();
    if (blocks === undefined || canvas.clientWidth === 0 || canvas.clientHeight === 0) return undefined;
    ndc.set((x / canvas.clientWidth) * 2 - 1, -(y / canvas.clientHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.intersectObject(blocks[mesh])[0]?.instanceId;
  };
  const update = (pointerMoved: boolean): void => {
    const blocks = source.blocks();
    if (pointer === undefined || blocks === undefined || source.moving()) return;
    const index = pick(pointer.x, pointer.y);
    const notice = hoverNotice(hovered, index, pointerMoved);
    if (index !== hovered) {
      source.highlight()?.light(index === undefined ? undefined : blocks.solid, index);
      hovered = index;
      source.render();
    }
    const cell = index === undefined ? undefined : source.pickable()[index];
    if (notice === 'hit' && cell !== undefined) listener?.({ cell, x: pointer.x, y: pointer.y });
    else if (notice === 'none') listener?.(undefined);
  };
  const cellAt = (x: number, y: number): BlockCell | undefined => {
    const index = source.moving() ? undefined : pick(x, y);
    return index === undefined ? undefined : source.pickable()[index];
  };
  const ghostAt = (x: number, y: number): boolean => !source.moving() && pick(x, y, 'faint') !== undefined;
  const hide = (): void => {
    if (hovered === undefined) return;
    hovered = undefined;
    source.highlight()?.light(undefined, undefined);
    listener?.(undefined);
    source.render();
  };
  const clear = (): void => {
    pointer = undefined;
    hide();
  };
  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === 'touch' || event.buttons !== 0) return clear();
    const box = canvas.getBoundingClientRect();
    pointer = { x: event.clientX - box.left, y: event.clientY - box.top };
    update(true);
  };
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', clear);
  canvas.addEventListener('pointerdown', clear);
  return {
    update,
    hide,
    clear,
    cellAt,
    ghostAt,
    onHover: (next) => {
      listener = next;
    },
    dispose: () => {
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', clear);
      canvas.removeEventListener('pointerdown', clear);
      listener = undefined;
    },
  };
}
