import { QueryError } from '../query/index.ts';
import type { CubeAxisName, CubeView } from './model.ts';

const AXES: readonly CubeAxisName[] = ['account', 'product', 'metric'];
const isAxis = (value: unknown): value is CubeAxisName => AXES.some((axis) => axis === value);

export type Slicing = Exclude<CubeView, { readonly mode: 'full' }>;

export const fullView = (): CubeView => ({ mode: 'full' });

const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null;

/** Reads a slice or a front view from a caller who may ignore the types. Throws `QueryError` for anything else. */
export function readSlicing(raw: unknown): Slicing {
  if (isObject(raw) && 'mode' in raw && (raw.mode === 'slice' || raw.mode === 'front') && 'axis' in raw && 'id' in raw && isAxis(raw.axis) && typeof raw.id === 'string') {
    return { mode: raw.mode, axis: raw.axis, id: raw.id };
  }
  throw new QueryError([
    { code: 'invalid_argument', key: 'view', expected: 'view', message: 'view must be absent, {mode: "full"}, or a slice or front with an account, product, or metric axis and a string id' },
  ]);
}

/** Like `readSlicing`, and a whole cube too. The answer is a new value. */
export function readView(raw: unknown): CubeView {
  return raw === undefined || (isObject(raw) && 'mode' in raw && raw.mode === 'full') ? fullView() : readSlicing(raw);
}
