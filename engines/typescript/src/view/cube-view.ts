import { QueryError } from '../query/index.ts';
import type { CubeAxisName, CubeView } from './model.ts';

const AXES: readonly CubeAxisName[] = ['account', 'product', 'metric'];
const isAxis = (value: unknown): value is CubeAxisName => AXES.some((axis) => axis === value);

export const fullView = (): CubeView => ({ mode: 'full' });

/** Reads a view from a caller who may ignore the types. A view is one value, so a copy of it is returned. */
export function readView(raw: unknown): CubeView {
  if (raw === undefined) return fullView();
  if (typeof raw === 'object' && raw !== null && 'mode' in raw) {
    if (raw.mode === 'full') return fullView();
    if ((raw.mode === 'slice' || raw.mode === 'front') && 'axis' in raw && 'id' in raw && isAxis(raw.axis) && typeof raw.id === 'string') {
      return { mode: raw.mode, axis: raw.axis, id: raw.id };
    }
  }
  throw new QueryError([
    { code: 'invalid_argument', key: 'view', expected: 'view', message: 'view must be absent, {mode: "full"}, or a slice or front with an account, product, or metric axis and a string id' },
  ]);
}
