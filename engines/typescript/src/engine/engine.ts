import type { Matrix } from '../query/index.ts';
import { createView } from '../view/index.ts';
import type { CubeModel } from '../view/index.ts';

export type EngineState = {
  readonly date: string;
  /** The accounts in the cube, in taxonomy order. */
  readonly accounts: readonly string[];
  readonly autoRotate: boolean;
};

export type AttachResult = { readonly ok: true } | { readonly ok: false; readonly reason: 'webgl_unavailable' };

export type Engine = {
  /** A new value after every change, never mutated in place. */
  readonly state: EngineState;
  /** What the cube shows now. */
  readonly cube: CubeModel;
  /** Throws `QueryError` for an unknown account and then changes nothing. */
  setAccounts(accounts: readonly string[]): void;
  setAutoRotate(on: boolean): void;
  resetCamera(): void;
  /** Called after every state change with the new state. Returns the function that stops it. */
  subscribe(listener: (state: EngineState) => void): () => void;
  /** Starts drawing on the canvas. A failure is a value and leaves the rest of the engine usable. */
  attach(canvas: HTMLCanvasElement): AttachResult;
  /** Frees what drawing used. Calling it again does nothing. */
  dispose(): void;
};

/** Throws `QueryError` when `date` is not a day the query accepts. */
export function createEngine(matrix: Matrix, options: { readonly date: string }): Engine {
  const view = createView(matrix);
  const { date } = options;
  let cube = view.cube({ date });
  let state: EngineState = { date, accounts: cube.accounts, autoRotate: false };
  const listeners = new Set<(state: EngineState) => void>();

  const change = (next: EngineState): void => {
    state = next;
    for (const listener of [...listeners]) listener(state);
  };

  return {
    get state() {
      return state;
    },
    get cube() {
      return cube;
    },
    setAccounts(accounts) {
      const next = view.cube({ date, accounts });
      if (next.accounts.join() === state.accounts.join()) return;
      cube = next;
      change({ ...state, accounts: next.accounts });
    },
    setAutoRotate(on) {
      if (on !== state.autoRotate) change({ ...state, autoRotate: on });
    },
    resetCamera() {},
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    attach() {
      return { ok: false, reason: 'webgl_unavailable' };
    },
    dispose() {},
  };
}
