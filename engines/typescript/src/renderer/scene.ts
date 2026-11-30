import { AmbientLight, DirectionalLight, PMREMGenerator, Scene } from 'three';
import type { Camera, WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { backgroundOf } from './background.ts';
import { disposeTree } from './dispose.ts';
import type { Appearance } from './palette.ts';

export function getWebGL2(canvas: HTMLCanvasElement): WebGL2RenderingContext | null {
  try {
    return canvas.getContext('webgl2');
  } catch {
    return null;
  }
}

/**
 * A canvas the page gives no CSS size takes its layout size from its width and height attributes, and `setSize`
 * rewrites those at the pixel ratio, so each resize would grow it again. Each such dimension is fixed in CSS at
 * the size it has now. A dimension follows the attributes when changing the attribute moves the layout.
 */
export function pinUnstyledSize(canvas: HTMLCanvasElement): void {
  for (const [attribute, client] of [['width', 'clientWidth'], ['height', 'clientHeight']] as const) {
    const before = canvas[client];
    const value = canvas[attribute];
    canvas[attribute] = value + 1;
    const follows = canvas[client] !== before;
    canvas[attribute] = value;
    if (follows) canvas.style[attribute] = `${before}px`;
  }
}

export const EXPOSURE = 0.8;
const ENVIRONMENT_INTENSITY = 0.12;

/** Reflections come from a studio room, so the glossy blocks have something to mirror. */
export function buildScene(gl: WebGLRenderer, { theme, background }: Required<Appearance>): Scene {
  const scene = new Scene();
  if (background === 'filled') scene.background = backgroundOf(theme);
  const pmrem = new PMREMGenerator(gl);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  scene.environmentIntensity = ENVIRONMENT_INTENSITY;
  // RoomEnvironment.dispose frees the geometries and materials but not its InstancedMesh's instance buffer.
  disposeTree(room);
  pmrem.dispose();
  scene.add(new AmbientLight(0xffffff, 0.35));
  const key = new DirectionalLight(0xffe3c4, 1.2);
  key.position.set(5, 3, 6);
  scene.add(key);
  const rim = new DirectionalLight(0x8ab8ff, 1.4);
  rim.position.set(-4, 2, -5);
  scene.add(rim);
  return scene;
}

const HEADLIGHT_INTENSITY = 0.9;

/**
 * A light that travels with the camera and shines where it looks. The key and rim lights are fixed in the world,
 * so a face they do not reach, such as a slice seen from the left, would otherwise be lit by the ambient light alone.
 */
export function addHeadlight(scene: Scene, camera: Camera): void {
  const headlight = new DirectionalLight(0xffffff, HEADLIGHT_INTENSITY);
  headlight.target.position.set(0, 0, -1);
  camera.add(headlight, headlight.target);
  scene.add(camera);
}
