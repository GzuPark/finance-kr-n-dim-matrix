import { WebGLRenderer, Scene, Color } from 'three';

import { BACKGROUND } from './palette.ts';
import type { CubeModel } from '../view/index.ts';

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

function getWebGL2(canvas: HTMLCanvasElement): WebGL2RenderingContext | null {
  try {
    return canvas.getContext('webgl2');
  } catch {
    return null;
  }
}

export function createRenderer(canvas: HTMLCanvasElement): RendererResult {
  const context = getWebGL2(canvas);
  if (context === null) return { ok: false, reason: 'webgl_unavailable' };

  const gl = new WebGLRenderer({ canvas, context, antialias: true });
  const scene = new Scene();
  scene.background = new Color(BACKGROUND);
  let disposed = false;
  return {
    ok: true,
    renderer: {
      show: () => {},
      setAutoRotate: () => {},
      resetCamera: () => {},
      dispose: () => {
        if (disposed) return;
        disposed = true;
        gl.dispose();
      },
    },
  };
}
