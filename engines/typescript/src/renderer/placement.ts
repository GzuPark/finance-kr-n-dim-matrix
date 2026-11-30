/**
 * The edge an axis takes, given how well it fits on each edge. The edge it took last time stays unless another
 * edge scores strictly more. Among edges with the most, the first wins.
 */
export function chooseEdge(scores: readonly number[], previous: number | undefined): number {
  let best = previous !== undefined && previous < scores.length ? previous : 0;
  for (let edge = 0; edge < scores.length; edge += 1) {
    if (scores[edge]! > scores[best]!) best = edge;
  }
  return best;
}
