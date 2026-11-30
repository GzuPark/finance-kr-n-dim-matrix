/** The most one frame turns the cube by, so a tab that comes back from the background does not jump. */
export const MAX_FRAME_SECONDS = 0.1;

/** Seconds between two `requestAnimationFrame` timestamps in milliseconds. The first frame after starting has none. */
export function frameSeconds(previous: number | undefined, now: number): number {
  if (previous === undefined) return 0;
  return Math.min((now - previous) / 1000, MAX_FRAME_SECONDS);
}
