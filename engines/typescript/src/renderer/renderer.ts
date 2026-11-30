import { AmbientLight, Color, DirectionalLight, Group, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import type { CubeModel, Point } from '../view/index.ts';
import { boundsKey, startView } from './camera.ts';
import { buildCells, cellExtent } from './cells.ts';
import { disposeTree } from './dispose.ts';
import { buildLabels } from './labels.ts';
import type { Labels } from './labels.ts';
import { BACKGROUND } from './palette.ts';

export type Renderer = {
  /** Replaces what is drawn. */
  show(model: CubeModel): void;
  setAutoRotate(on: boolean): void;
  /** Back to the starting viewpoint. */
  resetCamera(): void;
  /** Frees every GPU and DOM resource. Calling it again does nothing. */
  dispose(): void;
};

export type RendererResult =
  | { readonly ok: true; readonly renderer: Renderer }
  | { readonly ok: false; readonly reason: 'webgl_unavailable' };

const FOV = 50;
const MAX_PIXEL_RATIO = 2;
const AUTO_ROTATE_SPEED = 2;

function getWebGL2(canvas: HTMLCanvasElement): WebGL2RenderingContext | null {
  try {
    return canvas.getContext('webgl2');
  } catch {
    return null;
  }
}

function buildScene(): Scene {
  const scene = new Scene();
  scene.background = new Color(BACKGROUND);
  scene.add(new AmbientLight(0xffffff, 1.4));
  const sun = new DirectionalLight(0xffffff, 2.2);
  sun.position.set(3, 5, 4);
  scene.add(sun);
  return scene;
}

export function createRenderer(canvas: HTMLCanvasElement): RendererResult {
  const context = getWebGL2(canvas);
  if (context === null) return { ok: false, reason: 'webgl_unavailable' };

  const gl = new WebGLRenderer({ canvas, context, antialias: true });
  const scene = buildScene();
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 1000);
  let drawn: Group | undefined;
  let labels: Labels | undefined;
  let extent: readonly Point[] = [];
  let fittedTo: string | undefined;
  let disposed = false;

  const render = () => {
    labels?.face(camera);
    gl.render(scene, camera);
  };

  canvas.style.touchAction = 'none';
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableDamping = false;
  controls.autoRotateSpeed = AUTO_ROTATE_SPEED;
  controls.addEventListener('change', render);
  let frame: number | undefined;
  const spin = () => {
    controls.update();
    frame = requestAnimationFrame(spin);
  };
  const stopSpinning = () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
  };

  const resize = () => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;
    gl.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    gl.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    render();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  const resetCamera = () => {
    const view = startView(extent, camera.aspect, FOV);
    const distance = view.position.distanceTo(view.target);
    camera.position.copy(view.position);
    controls.target.copy(view.target);
    controls.minDistance = view.radius / 2;
    controls.maxDistance = distance * 3;
    controls.update();
    render();
  };

  return {
    ok: true,
    renderer: {
      show: (model) => {
        if (disposed) return;
        if (drawn !== undefined) disposeTree(drawn);
        labels = buildLabels(model.labels, model.cells.filter(({ shape }) => shape === 'block').map(({ at }) => at));
        drawn = new Group().add(buildCells(model.cells), labels.group);
        scene.add(drawn);
        extent = [...cellExtent(model.cells), ...labels.extent];
        const key = boundsKey(extent);
        if (key !== fittedTo) {
          fittedTo = key;
          resetCamera();
        } else render();
      },
      setAutoRotate: (on) => {
        if (disposed) return;
        controls.autoRotate = on;
        stopSpinning();
        if (on) frame = requestAnimationFrame(spin);
      },
      resetCamera: () => {
        if (!disposed) resetCamera();
      },
      dispose: () => {
        if (disposed) return;
        disposed = true;
        stopSpinning();
        controls.dispose();
        observer.disconnect();
        if (drawn !== undefined) disposeTree(drawn);
        gl.dispose();
      },
    },
  };
}
