import type { CubeView } from '../view/index.ts';

/**
 * Whether dragging may turn the camera. The front view faces one slice, so it keeps the camera still while it is
 * locked. A drag during a movement ends the movement first and then follows the same rule.
 */
export function mayRotate(mode: CubeView['mode'] | undefined, frontLocked: boolean): boolean {
  return !(mode === 'front' && frontLocked);
}
