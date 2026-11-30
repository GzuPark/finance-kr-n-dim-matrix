import { ACESFilmicToneMapping, AmbientLight, DirectionalLight, Group, PerspectiveCamera, PMREMGenerator, Raycaster, Scene, Texture, Vector2, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import type { CubeCell, CubeModel, Point } from '../view/index.ts';
import { boundsKey, frontView, poseOf, positionOf, reframe, startView } from './camera.ts';
import { buildAxes } from './axes.ts';
import type { Axes } from './axes.ts';
import { backgroundOf } from './background.ts';
import { blockCells, cellExtent, createBlocks, placedOf } from './cells.ts';
import type { Blocks, BlockCell } from './cells.ts';
import { disposeTree } from './dispose.ts';
import { buildFront } from './front.ts';
import type { Front } from './front.ts';
import { frameSeconds } from './spin.ts';
import { createHighlight, hoverNotice } from './highlight.ts';
import type { Highlight } from './highlight.ts';
import { begin, finished, frameAt, MOVEMENT_MS, retarget } from './motion.ts';
import type { CameraPose, Frame, Movement } from './motion.ts';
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

const reducedMotion = (): boolean => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where the text of the front view is, as a share of the movement into it. It comes in over the last part. */
const textOpacity = (progress: number): number => Math.min(1, Math.max(0, (progress - 0.7) / 0.3));

/** Where the camera stood before the front view, and the bounds it was fitted to. */
type Saved = { readonly pose: CameraPose; readonly key: string };

/** The pose to take. `fresh` is a new fit of the view, as opposed to the pose the user has now. `limits` is what the zoom limits follow. */
type Target = { readonly pose: CameraPose; readonly fresh: boolean; readonly limits: { readonly radius: number; readonly distance: number }; readonly aim: () => CameraPose };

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
  let model: CubeModel | undefined;
  let drawn: Group | undefined;
  let axes: Axes | undefined;
  let blocks: Blocks | undefined;
  let front: Front | undefined;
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
  /** Where each block stands once the movement, if any, is over. */
  let settled: Frame['cells'] = new Map();
  let motion: Movement | undefined;
  let saved: Saved | undefined;
  let pendingLimits: Target['limits'] | undefined;
  /** Where the movement in progress ends, asked again when the canvas changes shape. */
  let aim: Target['aim'] | undefined;
  let wantsSpin = false;
  /** The camera is being put somewhere by the code, so `controls` changes are not the user's. */
  let applying = false;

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
    return raycaster.intersectObject(blocks.solid)[0]?.instanceId;
  };
  /** Lights the block under the pointer and tells the listener. Draws only when the block changed. Does nothing during a movement. */
  const updateHover = (pointerMoved: boolean): void => {
    if (pointer === undefined || blocks === undefined || motion !== undefined) return;
    const index = pick(pointer.x, pointer.y);
    const notice = hoverNotice(hovered, index, pointerMoved);
    if (index !== hovered) {
      highlight?.light(index === undefined ? undefined : blocks.solid, index);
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
    if (motion !== undefined) settle(motion.to);
  });
  controls.addEventListener('end', () => {
    interacting = false;
  });
  controls.addEventListener('change', () => {
    if (applying) return;
    if (interacting) moved = true;
    render();
    updateHover(false);
  });

  let frame: number | undefined;
  let lastFrame: number | undefined;
  const loop = (now: number) => {
    frame = undefined;
    if (motion !== undefined) step(now);
    else if (controls.autoRotate) controls.update(frameSeconds(lastFrame, now));
    lastFrame = now;
    if (motion !== undefined || controls.autoRotate) wake();
    else lastFrame = undefined;
  };
  const wake = () => {
    if (frame === undefined && !disposed && (motion !== undefined || controls.autoRotate)) frame = requestAnimationFrame(loop);
  };
  const stopLoop = () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    lastFrame = undefined;
  };
  /** Auto-rotate turns only at rest, and not in the front view, where the slice has to stay faced. */
  const syncSpin = () => {
    controls.autoRotate = wantsSpin && model?.view.mode !== 'front' && motion === undefined;
    wake();
  };

  const applyPose = (pose: CameraPose): void => {
    camera.position.copy(positionOf(pose));
    controls.target.set(...pose.target);
    applying = true;
    controls.update();
    applying = false;
  };
  const limitZoom = (radius: number, distance: number): void => {
    controls.minDistance = radius / 2;
    controls.maxDistance = distance * 3;
  };
  const freeZoom = (): void => {
    controls.minDistance = 0;
    controls.maxDistance = Infinity;
  };
  const aspect = () => (sized ? camera.aspect : 1);

  /** Where the camera stands to see the model whole, seen from `direction`, or to face the slice in the front view. */
  const homeOf = (direction?: Point): { readonly pose: CameraPose; readonly radius: number } => {
    if (model?.view.mode === 'front' && model.focus !== undefined) {
      const view = frontView(model.focus, front?.around, aspect(), FOV);
      return { pose: poseOf(view.target, view.position), radius: view.radius };
    }
    const view = startView(extent, aspect(), FOV, direction);
    return { pose: poseOf(view.target, view.position), radius: view.radius };
  };

  /** Puts the camera on a fresh fit. `moved` and the aspect it fits are reset with it. */
  const fit = ({ pose, radius }: { readonly pose: CameraPose; readonly radius: number }): void => {
    limitZoom(radius, pose.distance);
    applyPose(pose);
    framedAt = sized ? camera.aspect : undefined;
    moved = false;
  };

  /** Ends any movement where it was going and draws that. */
  function settle(to: Frame): void {
    motion = undefined;
    settled = to.cells;
    blockOf = blocks?.place(to.cells) ?? [];
    if (pendingLimits !== undefined) limitZoom(pendingLimits.radius, pendingLimits.distance);
    pendingLimits = undefined;
    applyPose(to.pose);
    front?.setOpacity(1);
    syncSpin();
    render();
  }

  function step(now: number): void {
    if (motion === undefined) return;
    if (finished(motion, now)) return settle(motion.to);
    const current = frameAt(motion, now);
    blocks?.place(current.cells);
    applyPose(current.pose);
    front?.setOpacity(textOpacity((now - motion.start) / motion.duration));
    render();
  }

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
    if (motion !== undefined && aim !== undefined) {
      const home = homeOf();
      pendingLimits = { radius: home.radius, distance: home.pose.distance };
      motion = { ...motion, to: { ...motion.to, pose: aim() } };
      framedAt = camera.aspect;
      return;
    }
    const next = reframe(framedAt, camera.aspect, moved);
    if (next === 'fit' || (next === 'limits' && model?.view.mode === 'front')) return resetCamera();
    if (next === 'limits') {
      const home = homeOf();
      limitZoom(home.radius, home.pose.distance);
      framedAt = camera.aspect;
    }
    render();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  function resetCamera(): void {
    if (motion !== undefined) settle(motion.to);
    fit(homeOf());
    render();
  }

  /**
   * Where the camera goes for the model just made current, given what was drawn `now`. Entering the front view
   * keeps the camera it leaves, and leaving it returns there when the cube's bounds are the same.
   */
  const targetFor = (wasFront: boolean, key: string, now: Frame | undefined): Target => {
    const fresh = (direction?: Point, pose?: CameraPose): Target => {
      const home = homeOf(direction);
      return { pose: pose ?? home.pose, fresh: true, limits: { radius: home.radius, distance: home.pose.distance }, aim: () => pose ?? homeOf(direction).pose };
    };
    if (model?.view.mode === 'front') {
      if (!wasFront && now !== undefined) saved = { pose: now.pose, key: fittedTo ?? key };
      return fresh();
    }
    const before = wasFront ? saved : undefined;
    if (wasFront) saved = undefined;
    if (now === undefined) return fresh();
    if (before !== undefined && before.key === key) return fresh(before.pose.direction, before.pose);
    if (wasFront || key !== fittedTo) return fresh((before?.pose ?? now.pose).direction);
    const home = homeOf();
    return { pose: now.pose, fresh: false, limits: { radius: home.radius, distance: home.pose.distance }, aim: () => now.pose };
  };

  return {
    ok: true,
    renderer: {
      show: (next) => {
        if (disposed) return;
        clearHover();
        const now = performance.now();
        const before: Frame | undefined = motion !== undefined ? frameAt(motion, now) : model === undefined ? undefined : { cells: settled, pose: poseOf(controls.target, camera.position) };
        if (drawn !== undefined) disposeTree(drawn);
        const label = THEME_COLORS[appearance.theme].label;
        const shown = blockCells(next.cells);
        axes = buildAxes(next.axes, shown.map(({ at }) => at), label, shown.filter(({ dimmed }) => !dimmed).map(({ at }) => at));
        highlight = createHighlight(label);
        blocks = createBlocks(next.cells);
        front = buildFront(next, label);
        drawn = new Group().add(blocks.group, axes.group, highlight.outline);
        if (front !== undefined) drawn.add(front.group);
        scene.add(drawn);
        extent = [...cellExtent(next.cells), ...axes.extent];
        const key = boundsKey(extent);
        const wasFront = model?.view.mode === 'front';
        model = next;
        const target = targetFor(wasFront, key, before);
        fittedTo = key;
        const to: Frame = { cells: placedOf(next.cells, next.view.mode), pose: target.pose };
        pendingLimits = target.limits;
        aim = target.aim;
        if (target.fresh) {
          framedAt = sized ? camera.aspect : undefined;
          moved = false;
        }
        if (before === undefined || reducedMotion()) return settle(to);
        const movement = motion === undefined ? begin(before, to, now, MOVEMENT_MS) : retarget(motion, now, to, MOVEMENT_MS);
        motion = movement;
        blockOf = [];
        freeZoom();
        syncSpin();
        step(now);
      },
      onHover: (listener) => {
        hoverListener = listener;
      },
      setAutoRotate: (on) => {
        if (disposed) return;
        wantsSpin = on;
        syncSpin();
      },
      resetCamera: () => {
        if (!disposed) resetCamera();
      },
      dispose: () => {
        if (disposed) return;
        disposed = true;
        stopLoop();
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
