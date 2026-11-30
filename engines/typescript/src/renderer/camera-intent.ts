import type { CubeView, Point } from '../view/index.ts';
import { reframe } from './camera.ts';
import type { CameraPose } from './motion.ts';

/**
 * Who chose the pose the camera is at or going to. `fitted` is the renderer's fit of the view, the face of the
 * slice in the front view, which a new canvas shape fits again. `user` is a pose the user turned or zoomed to,
 * which stays.
 */
export type Intent = 'fitted' | 'user';

/** Where the camera stood before the front view, the bounds it was fitted to, and who chose it. */
export type Return = { readonly pose: CameraPose; readonly key: string; readonly intent: Intent };

export type CameraState = {
  readonly mode: CubeView['mode'] | undefined;
  readonly intent: Intent;
  /** The bounds of the view last shown. */
  readonly key: string | undefined;
  /** Where leaving the front view goes back to. */
  readonly returnTo: Return | undefined;
};

/** Where to put the camera: a fit of the view seen from `direction` (the default when absent; the front view always faces its slice), or a pose. */
export type Placement = { readonly kind: 'fit'; readonly direction: Point | undefined } | { readonly kind: 'pose'; readonly pose: CameraPose };

/** The camera as drawn: the pose on screen, and where the movement in progress ends. */
export type Drawn = { readonly at: CameraPose; readonly heading: CameraPose | undefined };

/** A view to show, and the camera before it. `drawn` is `undefined` when nothing was drawn yet. */
export type Shown = { readonly mode: CubeView['mode']; readonly key: string; readonly drawn: Drawn | undefined };

export const START: CameraState = { mode: undefined, intent: 'fitted', key: undefined, returnTo: undefined };

const fitFrom = (direction: Point | undefined): Placement => ({ kind: 'fit', direction });

/**
 * Where the camera goes for a new view. Entering the front view remembers the camera it leaves, and leaving it
 * returns there when the bounds are the same. Between whole and slice the direction stays.
 */
export function afterShow(state: CameraState, { mode, key, drawn }: Shown): { readonly state: CameraState; readonly placement: Placement } {
  // The pose a movement in progress is going to counts, not the one it passes through, so a view changed twice stops nowhere in between.
  const now = drawn === undefined ? undefined : (drawn.heading ?? drawn.at);
  const next = (placement: Placement, intent: Intent, returnTo: Return | undefined) => ({ state: { mode, key, intent, returnTo }, placement });
  const wasFront = state.mode === 'front';
  if (mode === 'front') {
    const returnTo = wasFront ? state.returnTo : now === undefined ? undefined : { pose: now, key: state.key ?? key, intent: state.intent };
    return next(fitFrom(undefined), 'fitted', returnTo);
  }
  if (now === undefined) return next(fitFrom(undefined), 'fitted', undefined);
  if (wasFront) {
    const back = state.returnTo;
    if (back !== undefined && back.key === key) return next({ kind: 'pose', pose: back.pose }, back.intent, undefined);
    return next(fitFrom((back?.pose ?? now).direction), 'fitted', undefined);
  }
  if (key !== state.key) return next(fitFrom(now.direction), 'fitted', undefined);
  return next({ kind: 'pose', pose: now }, state.intent, undefined);
}

/** The user turned or zoomed the camera. */
export const afterUserMove = (state: CameraState): CameraState => ({ ...state, intent: 'user' });

/** Back to the starting viewpoint. */
export const afterReset = (state: CameraState): { readonly state: CameraState; readonly placement: Placement } => ({ state: { ...state, intent: 'fitted' }, placement: fitFrom(undefined) });

/**
 * What a new canvas shape does to the camera at rest at `at`, given `framedAt`, the aspect the view was last
 * framed for (see `reframe`). A fit is fitted again from where it is seen now, which is the direction it was
 * fitted from unless auto-rotate turned it. A pose of the user's only moves the zoom limits.
 */
export function afterResize(state: CameraState, framedAt: number | undefined, aspect: number, at: CameraPose): { readonly state: CameraState; readonly change: Placement | 'limits' | 'none' } {
  const change = reframe(framedAt, aspect, state.intent === 'user');
  if (change === 'limits' && state.mode === 'front') return { state: { ...state, intent: 'fitted' }, change: fitFrom(undefined) };
  // Before anything is shown the camera has no direction of its own yet.
  if (change === 'fit') return { state, change: fitFrom(state.mode === undefined ? undefined : at.direction) };
  return { state, change };
}

/** Locking the front view while the user has turned or zoomed away faces the slice again. */
export function afterLock(state: CameraState, on: boolean): { readonly state: CameraState; readonly placement: Placement | undefined } {
  if (!on || state.mode !== 'front' || state.intent !== 'user') return { state, placement: undefined };
  return { state: { ...state, intent: 'fitted' }, placement: fitFrom(undefined) };
}
