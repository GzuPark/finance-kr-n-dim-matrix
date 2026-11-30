import { ACESFilmicToneMapping, AmbientLight, DirectionalLight, Group, InstancedMesh, PerspectiveCamera, PMREMGenerator, Raycaster, Scene, Texture, Vector2, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import type { CubeCell, CubeModel, Point } from '../view/index.ts';
import { boundsKey, reframe, startView } from './camera.ts';
import { buildAxes } from './axes.ts';
import type { Axes } from './axes.ts';
import type { StartView } from './camera.ts';
import { backgroundOf } from './background.ts';
import { blockCells, buildCells, cellExtent } from './cells.ts';
import type { BlockCell } from './cells.ts';
import { disposeTree } from './dispose.ts';
import { frameSeconds } from './spin.ts';
import { createHighlight, hoverNotice } from './highlight.ts';
import type { Highlight } from './highlight.ts';
import { THEME_COLORS, appearanceOf } from './palette.ts';
import type { Appearance } from './palette.ts';

/** The block under the pointer, and where the pointer is in CSS pixels from the canvas's top-left. */
export type Hit = { readonly cell: CubeCell; readonly x: number; readonly y: number };

export type Renderer = {
  /** Replaces what is drawn. */
  show(model: CubeModel): void;
  setAutoRotate(on: boolean): void;
  /**
   * The one listener told which block the pointer is over, or `undefined` when it is over none. It hears every
   * move over a block, and is not told of touch pointers or of moves while a button is down.
   */
  onHover(listener: (hit: Hit | undefined) => void): void;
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

/**
 * A canvas the page gives no CSS size takes its layout size from its width and height attributes, and `setSize`
 * rewrites those at the pixel ratio, so each resize would grow it again. Each such dimension is fixed in CSS at
 * the size it has now. A dimension follows the attributes when changing the attribute moves the layout.
 */
function pinUnstyledSize(canvas: HTMLCanvasElement): void {
  for (const [attribute, client] of [['width', 'clientWidth'], ['height', 'clientHeight']] as const) {
    const before = canvas[client];
    const value = canvas[attribute];
    canvas[attribute] = value + 1;
    const follows = canvas[client] !== before;
    canvas[attribute] = value;
    if (follows) canvas.style[attribute] = `${before}px`;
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
  let axes: Axes | undefined;
  let blocks: InstancedMesh | undefined;
  let blockOf: readonly BlockCell[] = [];
  let highlight: Highlight | undefined;
  let hovered: number | undefined;
  let pointer: { readonly x: number; readonly y: number } | undefined;
  let hoverListener: ((hit: Hit | undefined) => void) | undefined;
  let extent: readonly Point[] = [];
  let fittedTo: string | undefined;
  /** The aspect the view was last framed for, `undefined` until the canvas has had a size. */
  let framedAt: number | undefined;
  let sized = false;
  /** The user has turned or zoomed the camera since the last fit. */
  let moved = false;
  let disposed = false;

  const render = () => {
    axes?.face(camera);
    gl.render(scene, camera);
  };

  canvas.style.touchAction = 'none';
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableDamping = false;
  controls.autoRotateSpeed = AUTO_ROTATE_SPEED;
  const raycaster = new Raycaster();
  const ndc = new Vector2();
  const pick = (x: number, y: number): number | undefined => {
    if (blocks === undefined || canvas.clientWidth === 0 || canvas.clientHeight === 0) return undefined;
    ndc.set((x / canvas.clientWidth) * 2 - 1, -(y / canvas.clientHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.intersectObject(blocks)[0]?.instanceId;
  };
  /** Lights the block under the pointer and tells the listener. Draws only when the block changed. */
  const updateHover = (pointerMoved: boolean): void => {
    if (pointer === undefined || blocks === undefined) return;
    const index = pick(pointer.x, pointer.y);
    const notice = hoverNotice(hovered, index, pointerMoved);
    if (index !== hovered) {
      highlight?.light(index === undefined ? undefined : blocks, index);
      hovered = index;
      render();
    }
    const cell = index === undefined ? undefined : blockOf[index];
    if (notice === 'hit' && cell !== undefined) hoverListener?.({ cell, x: pointer.x, y: pointer.y });
    else if (notice === 'none') hoverListener?.(undefined);
  };
  const clearHover = (): void => {
    pointer = undefined;
    if (hovered === undefined) return;
    hovered = undefined;
    highlight?.light(undefined, undefined);
    hoverListener?.(undefined);
    render();
  };
  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === 'touch' || event.buttons !== 0) return clearHover();
    const box = canvas.getBoundingClientRect();
    pointer = { x: event.clientX - box.left, y: event.clientY - box.top };
    updateHover(true);
  };
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', clearHover);
  canvas.addEventListener('pointerdown', clearHover);
  let interacting = false;
  controls.addEventListener('start', () => {
    interacting = true;
  });
  controls.addEventListener('end', () => {
    interacting = false;
  });
  controls.addEventListener('change', () => {
    if (interacting) moved = true;
    render();
    updateHover(false);
  });
  let frame: number | undefined;
  let lastFrame: number | undefined;
  const spin = (now: number) => {
    controls.update(frameSeconds(lastFrame, now));
    lastFrame = now;
    frame = requestAnimationFrame(spin);
  };
  const stopSpinning = () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    lastFrame = undefined;
  };

  let pinned = false;
  const resize = () => {
    if (canvas.clientWidth === 0 || canvas.clientHeight === 0) return;
    if (!pinned) {
      pinned = true;
      pinUnstyledSize(canvas);
    }
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    gl.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    gl.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    sized = true;
    const next = reframe(framedAt, camera.aspect, moved);
    if (next === 'fit') return resetCamera();
    if (next === 'limits') limitZoom(startView(extent, camera.aspect, FOV));
    render();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  function limitZoom(view: StartView): void {
    controls.minDistance = view.radius / 2;
    controls.maxDistance = view.position.distanceTo(view.target) * 3;
    framedAt = sized ? camera.aspect : undefined;
  }
  function resetCamera(): void {
    const view = startView(extent, camera.aspect, FOV);
    camera.position.copy(view.position);
    controls.target.copy(view.target);
    limitZoom(view);
    moved = false;
    controls.update();
    render();
  }

  return {
    ok: true,
    renderer: {
      show: (model) => {
        if (disposed) return;
        clearHover();
        if (drawn !== undefined) disposeTree(drawn);
        blockOf = blockCells(model.cells);
        const label = THEME_COLORS[appearance.theme].label;
        axes = buildAxes(model.axes, blockOf.map(({ at }) => at), label);
        highlight = createHighlight(label);
        const cells = buildCells(model.cells);
        blocks = cells.children.find((child): child is InstancedMesh => child instanceof InstancedMesh);
        drawn = new Group().add(cells, axes.group, highlight.outline);
        scene.add(drawn);
        extent = [...cellExtent(model.cells), ...axes.extent];
        const key = boundsKey(extent);
        if (key !== fittedTo) {
          fittedTo = key;
          resetCamera();
        } else render();
      },
      onHover: (listener) => {
        hoverListener = listener;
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
        clearHover();
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerleave', clearHover);
        canvas.removeEventListener('pointerdown', clearHover);
        hoverListener = undefined;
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
