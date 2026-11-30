import { segmentsOverlap } from './overlap.ts';
import type { ScreenPoint } from './overlap.ts';

/** The line a label's text covers on the screen, and half the thickness of its letters. */
export type Footprint = {
  readonly segment: readonly [ScreenPoint, ScreenPoint];
  readonly halfThickness: number;
};

/**
 * The edge a run of labels takes, given how many of its labels are clear on each edge. The edge it took last
 * time stays unless another edge has strictly more clear labels. Among edges with the most, the first wins.
 */
export function chooseEdge(clearCounts: readonly number[], previous: number | undefined): number {
  let best = previous !== undefined && previous < clearCounts.length ? previous : 0;
  for (let edge = 0; edge < clearCounts.length; edge += 1) {
    if (clearCounts[edge]! > clearCounts[best]!) best = edge;
  }
  return best;
}

/** Whether `foot`, with letters `clearance` times as thick, comes within reach of any of `others`. */
export function overlapsFootprint(foot: Footprint, others: readonly Footprint[], clearance: number, count = others.length): boolean {
  for (let index = 0; index < count; index += 1) {
    const other = others[index]!;
    if (segmentsOverlap(foot.segment, foot.halfThickness * clearance, other.segment, other.halfThickness * clearance)) return true;
  }
  return false;
}

/**
 * Which labels of a run show, written into `shown`. `feet` has one entry per label in order, `undefined` for a
 * label that cannot sit on the chosen edge. A label shows unless an earlier label of the run that shows touches it.
 */
export function showFootprints(feet: readonly (Footprint | undefined)[], clearance: number, shown: boolean[]): void {
  shown.length = feet.length;
  for (let index = 0; index < feet.length; index += 1) {
    const foot = feet[index];
    let visible = foot !== undefined;
    if (foot !== undefined) {
      for (let earlier = 0; earlier < index && visible; earlier += 1) {
        const other = feet[earlier];
        if (shown[earlier] && other !== undefined && segmentsOverlap(foot.segment, foot.halfThickness * clearance, other.segment, other.halfThickness * clearance)) visible = false;
      }
    }
    shown[index] = visible;
  }
}
