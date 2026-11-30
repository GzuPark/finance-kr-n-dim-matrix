import { ACESFilmicToneMapping, Group, PerspectiveCamera, Texture, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import type { CellRef, CubeCell, CubeModel, Point } from '../view/index.ts';
import { boundsKey, frontView, poseOf, positionOf, startView } from './camera.ts';
import { afterLock, afterReset, afterResize, afterShow, afterUserMove, START } from './camera-intent.ts';
import type { CameraState, Placement } from './camera-intent.ts';
import { buildAxes } from './axes.ts';
import type { Axes } from './axes.ts';
import { blockCells, cellExtent, cellKey, createBlocks, placedOf, refOf } from './cells.ts';
import type { Blocks, BlockCell } from './cells.ts';
import { disposeTree } from './dispose.ts';
import { buildFront } from './front.ts';
import type { Front } from './front.ts';
import { createFrameLoop } from './frame-loop.ts';
import { createHighlight } from './highlight.ts';
import { createHover } from './hover.ts';
import { createClick } from './pick.ts';
import type { Highlight } from './highlight.ts';
import { begin, finished, frameAt, GONE_FADE, MOVEMENT_MS, retarget } from './motion.ts';
import type { CameraPose, Frame, Movement } from './motion.ts';
import { THEME_COLORS, appearanceOf } from './palette.ts';
import type { Appearance } from './palette.ts';
import { mayRotate } from './rotation.ts';
import { createSelection, onlySelectionDiffers } from './selection.ts';
import { addHeadlight, buildScene, EXPOSURE, getWebGL2, pinUnstyledSize } from './scene.ts';

/** The cell of the block under the pointer, and where the pointer is in CSS pixels from the canvas's top-left. */
export type Hit = { readonly cell: CellRef; readonly x: number; readonly y: number };

export type Renderer = {
  /** Replaces what is drawn. */
  show(model: CubeModel): void;
  setAutoRotate(on: boolean): void;
  /** While the front view is shown and this is on, dragging does not turn the camera. Turning it on while the camera is turned away faces the slice again. On at first. */
  setFrontLocked(on: boolean): void;
  /**
   * The one listener told which block the pointer is over, or `undefined` when it is over none. It hears every
   * move over a block, and is not told of touch pointers or of moves while a button is down.
   */
  onHover(listener: (hit: Hit | undefined) => void): void;
  /**
   * The one listener told what a press on the canvas landed on: the cell of the solid block under it, or `undefined` for empty
   * space. A press that moved, so that it turned or zoomed the cube, is not a pick, and neither is a press that
   * began while the blocks were moving. A dimmed block is not picked, as in `onHover`, and a press on one tells nothing.
   */
  onPick(listener: (cell: CellRef | undefined) => void): void;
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

const reducedMotion = (): boolean => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where the text of the front view is, as a share of the movement into it. It comes in over the last part. */
const textOpacity = (progress: number): number => Math.min(1, Math.max(0, (progress - 0.7) / 0.3));

/** What the zoom limits follow. */
type Limits = { readonly radius: number; readonly distance: number };

/** The blocks of the old drawing that are still showing in `before` and that `next` does not have. They fade out in the new drawing. */
function leaving(before: Frame | undefined, next: readonly CubeCell[], old: Blocks | undefined): readonly BlockCell[] {
  if (before === undefined || old === undefined) return [];
  const kept = new Set(next.map(cellKey));
  return old.cells.filter((cell) => !kept.has(cellKey(cell)) && (before.cells.get(cellKey(cell))?.fade ?? GONE_FADE) < GONE_FADE);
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
  addHeadlight(scene, camera);
  const selection = createSelection(THEME_COLORS[appearance.theme].selected);
  scene.add(selection.outline);
  let model: CubeModel | undefined;
  let drawn: Group | undefined;
  let axes: Axes | undefined;
  let blocks: Blocks | undefined;
  let front: Front | undefined;
  let blockOf: readonly BlockCell[] = [];
  let highlight: Highlight | undefined;
  let extent: readonly Point[] = [];
  let intent: CameraState = START;
  /** The aspect the view was last framed for, `undefined` until the canvas has had a size. */
  let framedAt: number | undefined;
  let sized = false;
  let disposed = false;
  /** Where each block stands once the movement, if any, is over. */
  let settled: Frame['cells'] = new Map();
  let motion: Movement | undefined;
  let pendingLimits: Limits | undefined;
  /** Where the movement in progress ends, asked again when the canvas changes shape. */
  let aim: Placement | undefined;
  let wantsSpin = false;
  let frontLocked = true;
  /** The text of the front view comes in over the last part of a movement, except when the movement only faces the slice again. */
  let textFollows = true;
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
  const hover = createHover(canvas, camera, {
    blocks: () => blocks,
    pickable: () => blockOf,
    highlight: () => highlight,
    moving: () => motion !== undefined,
    render,
  });
  let pickListener: ((cell: CellRef | undefined) => void) | undefined;
  /**
   * The press of the controls ended a movement. The controls hear `pointerdown` before or after the click does,
   * so the click asks this as well as whether a movement is running, and either way it hears that one was.
   */
  let cutShort = false;
  const click = createClick(
    canvas,
    () => motion !== undefined || cutShort,
    (x, y) => {
      if (motion !== undefined) return;
      const block = hover.blockAt(x, y);
      // A dimmed block is not pickable and is not empty space either, so a press on it leaves the pick as it is.
      if (block !== 'ghost') pickListener?.(block === undefined ? undefined : refOf(block));
    },
  );
  let interacting = false;
  controls.addEventListener('start', () => {
    interacting = true;
    if (motion === undefined) return;
    cutShort = true;
    settle(motion.to);
  });
  controls.addEventListener('end', () => {
    interacting = false;
    cutShort = false;
  });
  controls.addEventListener('change', () => {
    if (applying) return;
    if (interacting) intent = afterUserMove(intent);
    render();
    hover.update(false);
  });

  const loop = createFrameLoop(
    () => !disposed && (motion !== undefined || controls.autoRotate),
    (now, seconds) => {
      if (motion !== undefined) step(now);
      else if (controls.autoRotate) controls.update(seconds);
    },
  );
  /** Auto-rotate turns only at rest, and not in the front view, where the slice has to stay faced. */
  const syncSpin = () => {
    controls.autoRotate = wantsSpin && model?.view.mode !== 'front' && motion === undefined;
    loop.wake();
  };

  const syncRotate = () => {
    controls.enableRotate = mayRotate(model?.view.mode, frontLocked);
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
      return { pose: poseOf(view.target, view.position, model.focus.up), radius: view.radius };
    }
    const view = startView(extent, aspect(), FOV, direction);
    return { pose: poseOf(view.target, view.position), radius: view.radius };
  };

  /** The pose of `placement` now, and the zoom limits that go with it. */
  const poseFor = (placement: Placement): { readonly pose: CameraPose; readonly limits: Limits } => {
    const home = homeOf(placement.kind === 'fit' ? placement.direction : placement.pose.direction);
    return { pose: placement.kind === 'fit' ? home.pose : placement.pose, limits: { radius: home.radius, distance: home.pose.distance } };
  };

  /** Puts the camera at `placement` at once, with the aspect it fits. */
  const fit = (placement: Placement): void => {
    const { pose, limits } = poseFor(placement);
    limitZoom(limits.radius, limits.distance);
    applyPose(pose);
    framedAt = sized ? camera.aspect : undefined;
  };

  /** Moves from `before` to `to`, or from what a movement in progress shows. */
  const moveTo = (to: Frame, before: Frame, now: number): void => {
    motion = motion === undefined ? begin(before, to, now, MOVEMENT_MS) : retarget(motion, now, to, MOVEMENT_MS);
    blockOf = [];
    freeZoom();
    syncSpin();
    step(now);
  };

  /** Ends any movement where it was going and draws that. */
  function settle(to: Frame): void {
    motion = undefined;
    settled = to.cells;
    selection.follow(to.cells);
    blockOf = blocks?.place(to.cells) ?? [];
    if (pendingLimits !== undefined) limitZoom(pendingLimits.radius, pendingLimits.distance);
    pendingLimits = undefined;
    applyPose(to.pose);
    front?.setOpacity(1);
    syncSpin();
    render();
    hover.update(false);
  }

  function step(now: number): void {
    if (motion === undefined) return;
    if (finished(motion, now)) return settle(motion.to);
    const current = frameAt(motion, now);
    blocks?.place(current.cells);
    selection.follow(current.cells);
    applyPose(current.pose);
    front?.setOpacity(textFollows ? textOpacity((now - motion.start) / motion.duration) : 1);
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
      const { pose, limits } = poseFor(aim);
      pendingLimits = limits;
      motion = { ...motion, to: { ...motion.to, pose } };
      framedAt = camera.aspect;
      return;
    }
    const next = afterResize(intent, framedAt, camera.aspect, poseOf(controls.target, camera.position));
    intent = next.state;
    if (next.change === 'limits') {
      const home = homeOf();
      limitZoom(home.radius, home.pose.distance);
      framedAt = camera.aspect;
    } else if (next.change !== 'none') fit(next.change);
    render();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  function resetCamera(): void {
    if (motion !== undefined) settle(motion.to);
    const next = afterReset(intent);
    intent = next.state;
    fit(next.placement);
    render();
  }

  /** Only the selected cell differs, so nothing is placed again and the camera and the hover stay as they are. */
  const reselect = (next: CubeModel): void => {
    model = next;
    selection.select(next.cells.find((cell) => cell.selected));
    selection.follow(motion === undefined ? settled : frameAt(motion, performance.now()).cells);
    render();
  };

  return {
    ok: true,
    renderer: {
      show: (next) => {
        if (disposed) return;
        if (model !== undefined && onlySelectionDiffers(model, next)) return reselect(next);
        hover.hide();
        const now = performance.now();
        const before: Frame | undefined = motion !== undefined ? frameAt(motion, now) : model === undefined ? undefined : { cells: settled, pose: poseOf(controls.target, camera.position) };
        if (drawn !== undefined) disposeTree(drawn);
        const label = THEME_COLORS[appearance.theme].label;
        const shown = blockCells(next.cells);
        axes = buildAxes(next.axes, shown.map(({ at }) => at), label, shown.filter(({ dimmed }) => !dimmed).map(({ at }) => at));
        highlight = createHighlight(label);
        blocks = createBlocks([...next.cells, ...leaving(before, next.cells, blocks)]);
        front = buildFront(next, label);
        drawn = new Group().add(blocks.group, axes.group, highlight.outline);
        if (front !== undefined) drawn.add(front.group);
        scene.add(drawn);
        extent = [...cellExtent(next.cells), ...axes.extent];
        const drawnPose = before === undefined ? undefined : { at: before.pose, heading: motion?.to.pose };
        model = next;
        selection.select(next.cells.find((cell) => cell.selected));
        syncRotate();
        const chosen = afterShow(intent, { mode: next.view.mode, key: boundsKey(extent), drawn: drawnPose });
        intent = chosen.state;
        const target = poseFor(chosen.placement);
        const to: Frame = { cells: placedOf(next.cells, next.view.mode), pose: target.pose };
        pendingLimits = target.limits;
        aim = chosen.placement;
        framedAt = sized ? camera.aspect : undefined;
        if (before === undefined || reducedMotion()) return settle(to);
        textFollows = true;
        moveTo(to, before, now);
      },
      onHover: hover.onHover,
      onPick: (listener) => {
        pickListener = listener;
      },
      setAutoRotate: (on) => {
        if (disposed) return;
        wantsSpin = on;
        syncSpin();
      },
      setFrontLocked: (on) => {
        if (disposed || on === frontLocked) return;
        frontLocked = on;
        syncRotate();
        const next = afterLock(intent, on);
        intent = next.state;
        if (next.placement === undefined) return;
        const now = performance.now();
        const target = poseFor(next.placement);
        const from: Frame = motion !== undefined ? frameAt(motion, now) : { cells: settled, pose: poseOf(controls.target, camera.position) };
        const to: Frame = { cells: motion?.to.cells ?? settled, pose: target.pose };
        pendingLimits = target.limits;
        aim = next.placement;
        framedAt = sized ? camera.aspect : undefined;
        hover.hide();
        if (reducedMotion()) return settle(to);
        textFollows = false;
        moveTo(to, from, now);
      },
      resetCamera: () => {
        if (!disposed) resetCamera();
      },
      dispose: () => {
        if (disposed) return;
        disposed = true;
        loop.stop();
        hover.clear();
        hover.dispose();
        click.dispose();
        pickListener = undefined;
        controls.dispose();
        observer.disconnect();
        if (drawn !== undefined) disposeTree(drawn);
        disposeTree(selection.outline);
        scene.environment?.dispose();
        if (scene.background instanceof Texture) scene.background.dispose();
        gl.dispose();
      },
    },
  };
}
