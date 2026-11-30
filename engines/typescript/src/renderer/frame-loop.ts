import { frameSeconds } from './spin.ts';

export type FrameLoop = {
  /** Starts asking for frames if `wanted()` and none is pending. */
  wake(): void;
  stop(): void;
};

/**
 * The one `requestAnimationFrame` chain of a renderer. `onFrame` gets the time, and the seconds since the frame before
 * it (see `frameSeconds`). The chain goes on only while `wanted()`, so a renderer at rest asks for nothing.
 */
export function createFrameLoop(wanted: () => boolean, onFrame: (now: number, seconds: number) => void): FrameLoop {
  let frame: number | undefined;
  let last: number | undefined;
  const loop = (now: number) => {
    frame = undefined;
    onFrame(now, frameSeconds(last, now));
    last = now;
    if (wanted()) wake();
    else last = undefined;
  };
  function wake(): void {
    if (frame === undefined && wanted()) frame = requestAnimationFrame(loop);
  }
  return {
    wake,
    stop: () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      last = undefined;
    },
  };
}
