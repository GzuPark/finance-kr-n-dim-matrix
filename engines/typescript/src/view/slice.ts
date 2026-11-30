import { QueryError } from '../query/index.ts';
import type { Slicing } from './cube-view.ts';
import type { CubeAxisName, CubeCell, CubeView, Point } from './model.ts';

/** How far the cube reaches from its centre, in cube units. */
export type Reach = {
  readonly right: number;
  readonly top: number;
  readonly front: number;
  /** The same as `front`, for the plate of account-scope metrics. */
  readonly plateFront: number;
};

/** How many units past the grid's outermost row a pulled-out slice stands, centre to centre. The frame reaches at most `FRAME_MARGIN` past that row, so the slice's near face is clear of it. */
const PULL = 2;

/** For each axis, where one of its slices takes a cell out of the cube. Undefined for a cell that stays. */
const PULL_OUT: Record<CubeAxisName, (id: string, reach: Reach, cell: CubeCell) => Point | undefined> = {
  account: (id, { right }, { account, at }) => (account === id ? [-(right + PULL), at[1], at[2]] : undefined),
  product: (id, { top }, { product, at }) => (product === id ? [at[0], top + PULL, at[2]] : undefined),
  metric: (id, { front, plateFront }, { metric, product, at }) => (metric === id ? [at[0], at[1], (product === undefined ? plateFront : front) + PULL] : undefined),
};

/** Whether the cell of an account-scope metric is drawn with the slice. The plate has no place in the whole cube, and goes only with its account or its own metric. */
export function withSlice(view: CubeView, { account, metric }: Pick<CubeCell, 'account' | 'metric'>): boolean {
  if (view.mode === 'full') return false;
  return (view.axis === 'account' && account === view.id) || (view.axis === 'metric' && metric === view.id);
}

export const notInCube = ({ axis, id }: Slicing): QueryError =>
  new QueryError([{ code: 'unknown_id', kind: axis, id, message: `${axis} ${JSON.stringify(id)} is not in the cube` }]);

/** The cells with the slice moved out of the cube and the others dimmed. Throws `QueryError` when the slice has no cell. */
export function pullOut(cells: readonly CubeCell[], view: Slicing, reach: Reach): CubeCell[] {
  const moved = cells.map((cell) => PULL_OUT[view.axis](view.id, reach, cell));
  if (moved.every((at) => at === undefined)) throw notInCube(view);
  return cells.map((cell, index) => {
    const at = moved[index];
    return at === undefined ? { ...cell, dimmed: true } : { ...cell, at, dimmed: false };
  });
}
