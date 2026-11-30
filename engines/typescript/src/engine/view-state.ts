import type { CellRef, CubeView } from '../view/index.ts';

/** Where `back` goes from each mode. Leaving the front shows the slice again, and leaving the slice shows the whole cube. */
export function stepBack(view: CubeView): CubeView {
  switch (view.mode) {
    case 'full':
      return view;
    case 'slice':
      return { mode: 'full' };
    case 'front':
      return { mode: 'slice', axis: view.axis, id: view.id };
    default: {
      const unreachable: never = view;
      return unreachable;
    }
  }
}

export function sameView(a: CubeView, b: CubeView): boolean {
  return a.mode === b.mode && (a.mode === 'full' || b.mode === 'full' || (a.axis === b.axis && a.id === b.id));
}

export const sameCell = (a: CellRef, b: CellRef): boolean => a.account === b.account && a.product === b.product && a.metric === b.metric;
