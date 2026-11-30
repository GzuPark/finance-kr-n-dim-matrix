/** Where a pointer was when it went down or came up, in CSS pixels from the canvas's top-left. `pointerType` is `PointerEvent.pointerType`. */
export type Press = { readonly pointerId: number; readonly pointerType: string; readonly x: number; readonly y: number };

/** How far a mouse or a pen may travel between going down and coming up and still be a press and not a drag, in CSS pixels. */
export const CLICK_SLOP = 5;
/** The same for a finger, which rests less still. */
export const TOUCH_SLOP = 10;

/** Whether the same pointer came up where it went down, so that it picks a cell and does not turn or zoom the cube. */
export const isClick = (down: Press, up: Press): boolean =>
  down.pointerId === up.pointerId && Math.hypot(up.x - down.x, up.y - down.y) < (down.pointerType === 'touch' ? TOUCH_SLOP : CLICK_SLOP);

/**
 * What a ray from the camera meets first, from how far along it the nearest solid block and the nearest dimmed
 * block are. A dimmed block in front hides the solid block behind it from the pointer, though it shows it to the eye.
 */
export const frontmost = (solid: number | undefined, faint: number | undefined): 'solid' | 'faint' | undefined => {
  if (solid === undefined) return faint === undefined ? undefined : 'faint';
  return faint === undefined || solid <= faint ? 'solid' : 'faint';
};

export type Click = {
  /** Stops listening to the canvas and lets go of the listener. */
  dispose(): void;
};

/**
 * Tells `listener` where a press of the primary pointer ended. A second finger or a move past the slop while
 * it is down makes it a drag, and a drag tells nothing. Neither does a press that went down while `busy`.
 */
export function createClick(canvas: HTMLCanvasElement, busy: () => boolean, listener: (x: number, y: number) => void): Click {
  let down: Press | undefined;
  const placeOf = (event: PointerEvent): Press => {
    const box = canvas.getBoundingClientRect();
    return { pointerId: event.pointerId, pointerType: event.pointerType, x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const onDown = (event: PointerEvent) => {
    down = event.isPrimary && event.button === 0 && !busy() ? placeOf(event) : undefined;
  };
  const onMove = (event: PointerEvent) => {
    if (down !== undefined && !isClick(down, placeOf(event))) down = undefined;
  };
  const onUp = (event: PointerEvent) => {
    const start = down;
    down = undefined;
    const end = placeOf(event);
    if (start !== undefined && event.button === 0 && isClick(start, end)) listener(end.x, end.y);
  };
  const cancel = () => {
    down = undefined;
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', cancel);
  return {
    dispose: () => {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', cancel);
      down = undefined;
    },
  };
}
