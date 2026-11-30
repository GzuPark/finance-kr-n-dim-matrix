import { ACESFilmicToneMapping, AmbientLight, DirectionalLight, Group, PerspectiveCamera, PMREMGenerator, Scene, Texture, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import type { CubeModel, Point } from '../view/index.ts';
import { boundsKey, startView } from './camera.ts';
import { backgroundOf } from './background.ts';
import { buildCells, cellExtent } from './cells.ts';
import { disposeTree } from './dispose.ts';
import { THEME_COLORS, appearanceOf } from './palette.ts';
import type { Appearance } from './palette.ts';
import { buildLabels } from './labels.ts';
import type { Labels } from './labels.ts';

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

const EXPOSURE = 0.8;
const ENVIRONMENT_INTENSITY = 0.12;

/** Reflections come from a studio room, so the glossy blocks have something to mirror. */
function buildScene(gl: WebGLRenderer, { theme, background }: Required<Appearance>): Scene {
  const scene = new Scene();
  if (background === 'filled') scene.background = backgroundOf(theme);
  const pmrem = new PMREMGenerator(gl);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  scene.environmentIntensity = ENVIRONMENT_INTENSITY;
  room.dispose();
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

export function createRenderer(canvas: HTMLCanvasElement, options?: Appearance): RendererResult {
  const appearance = appearanceOf(options);
  const context = getWebGL2(canvas);
  if (context === null) return { ok: false, reason: 'webgl_unavailable' };

  const gl = new WebGLRenderer({ canvas, context, antialias: true, alpha: appearance.background === 'transparent' });
  gl.setClearColor(0x000000, 0);
  gl.toneMapping = ACESFilmicToneMapping;
  gl.toneMappingExposure = EXPOSURE;
  const scene = buildScene(gl, appearance);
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
        labels = buildLabels(
          model.labels,
          model.cells.filter(({ shape }) => shape === 'block').map(({ at }) => at),
          THEME_COLORS[appearance.theme].label,
        );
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
        scene.environment?.dispose();
        if (scene.background instanceof Texture) scene.background.dispose();
        gl.dispose();
      },
    },
  };
}
