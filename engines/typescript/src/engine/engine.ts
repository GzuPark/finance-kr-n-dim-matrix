import type { Matrix } from '../query/index.ts';
import { createRenderer } from '../renderer/index.ts';
import type { Appearance, Renderer } from '../renderer/index.ts';
import { createView } from '../view/index.ts';
import type { ChangedCell, CubeModel, CubeView, SelectableSituation, Slice } from '../view/index.ts';
import { hoverNamer } from './hover.ts';
import type { CubeHover } from './hover.ts';
import { sameView, stepBack } from './view-state.ts';

export type EngineState = {
  /** The day the cube shows. */
  readonly date: string;
  /** The day cells are compared with. Absent when nothing is compared. */
  readonly compareDate?: string;
  /** Whether government proposals count, as `include_pending` of a query. Off at first. */
  readonly includePending: boolean;
  /** The accounts in the cube, in taxonomy order. */
  readonly accounts: readonly string[];
  readonly autoRotate: boolean;
  /** In the front view, dragging does not turn the camera. On at first. */
  readonly frontLocked: boolean;
  /** What part of the cube is looked at. */
  readonly view: CubeView;
};

export type AttachResult = { readonly ok: true } | { readonly ok: false; readonly reason: 'webgl_unavailable' };

export type Engine = {
  /** A new value after every change, never mutated in place. */
  readonly state: EngineState;
  /** What the cube shows now. */
  readonly cube: CubeModel;
  /**
   * Shows the cube of another day. Until `setAccounts` is called the accounts follow the default selection of the
   * day. Throws `QueryError` for a date the query rejects and then changes nothing.
   */
  setDate(date: string): void;
  /**
   * Compares the cube with another day, and cells the two-date query finds a change in are marked `changed`.
   * `undefined` stops comparing. Throws `QueryError` for a date the query rejects and then changes nothing.
   */
  setCompareDate(date: string | undefined): void;
  /** Counts government proposals or not, and shows the cube again. Throws nothing. The same value does nothing. */
  setIncludePending(on: boolean): void;
  /** The cells that changed between the comparison date and the date, for the accounts in the cube. Empty without a comparison date. */
  changes(): readonly ChangedCell[];
  /** Throws `QueryError` for an unknown account and then changes nothing. The chosen accounts stay when the date changes. */
  setAccounts(accounts: readonly string[]): void;
  /** Looks at the whole cube, a slice pulled out of it, or a slice head-on. Throws `QueryError` for a view the cube lacks and then changes nothing. */
  setView(view: CubeView): void;
  /** Steps out of the front into its slice, and out of a slice into the whole cube. In the whole cube it does nothing. */
  back(): void;
  /** The values of the slice that is looked at, or `undefined` for the whole cube. The state's date and accounts. */
  slice(options?: { readonly situation?: SelectableSituation }): Slice | undefined;
  setAutoRotate(on: boolean): void;
  /** Locks or unlocks turning by drag in the front view. Locking again while the camera is turned away faces the slice again. */
  setFrontLocked(on: boolean): void;
  resetCamera(): void;
  /** Called after every state change with the new state. Returns the function that stops it. */
  subscribe(listener: (state: EngineState) => void): () => void;
  /**
   * Called with what the pointer is over, on every move over a block and with `undefined` when it leaves. Names
   * come from the taxonomy. Not part of `state`, so `subscribe` listeners are not told. A touch screen has no
   * hover. Returns the function that stops it.
   */
  subscribeHover(listener: (hover: CubeHover | undefined) => void): () => void;
  /** Starts drawing on the canvas. A failure is a value and leaves the rest of the engine usable. */
  attach(canvas: HTMLCanvasElement, appearance?: Appearance): AttachResult;
  /** Frees what drawing used. Calling it again does nothing. */
  dispose(): void;
};

/** What the cube is asked for. `chosen` is absent until the caller picks accounts, and then the picked accounts stay across dates. */
type Settings = { readonly date: string; readonly compare: string | undefined; readonly includePending: boolean; readonly chosen: readonly string[] | undefined };

/** Throws `QueryError` when `date` is not a day the query accepts. */
export function createEngine(matrix: Matrix, options: { readonly date: string }): Engine {
  const view = createView(matrix);
  const queryOf = ({ date, compare, includePending, chosen }: Settings) => ({ date, include_pending: includePending, ...(compare !== undefined && { compare }), ...(chosen !== undefined && { accounts: chosen }) });
  let settings: Settings = { date: options.date, compare: undefined, includePending: false, chosen: undefined };
  let cube = view.cube(queryOf(settings));
  let state: EngineState = { date: settings.date, includePending: false, accounts: cube.accounts, autoRotate: false, frontLocked: true, view: cube.view };
  let renderer: Renderer | undefined;
  const listeners = new Set<(state: EngineState) => void>();
  const hoverListeners = new Set<(hover: CubeHover | undefined) => void>();
  const nameHover = hoverNamer(matrix.taxonomy);

  const change = (next: EngineState): void => {
    state = next;
    for (const listener of [...listeners]) listener(state);
  };

  const dispose = (): void => {
    renderer?.dispose();
    renderer = undefined;
  };

  /** Takes `next` and the cube it asked for as the new state and tells the listeners. */
  const show = (shown: CubeModel, next: Settings): void => {
    settings = next;
    cube = shown;
    renderer?.show(cube);
    const { date, compare, includePending } = next;
    change({ date, ...(compare !== undefined && { compareDate: compare }), includePending, accounts: shown.accounts, autoRotate: state.autoRotate, frontLocked: state.frontLocked, view: shown.view });
  };

  /** `whole` shown in `wanted`, or `undefined` when the cube no longer has that account, product or metric to slice. */
  const keeping = (whole: CubeModel, next: Settings, wanted: CubeView): CubeModel | undefined =>
    wanted.mode !== 'full' && whole.sliceable[wanted.axis].includes(wanted.id) ? view.cube({ ...queryOf(next), accounts: whole.accounts, view: wanted }) : undefined;

  /** Shows the cube of `next` in the view that is looked at, or the whole cube when that view no longer stands. The cube is computed before anything changes, so a rejected `next` leaves everything as it was. */
  const settle = (next: Settings): void => {
    const whole = view.cube(queryOf(next));
    show(keeping(whole, next, state.view) ?? whole, next);
  };

  const setView = (wanted: CubeView): void => {
    const next = view.cube({ ...queryOf(settings), accounts: state.accounts, view: wanted });
    if (sameView(next.view, state.view)) return;
    show(next, settings);
  };

  return {
    get state() {
      return state;
    },
    get cube() {
      return cube;
    },
    setDate(date) {
      if (date === settings.date) return;
      settle({ ...settings, date });
    },
    setCompareDate(compare) {
      if (compare === settings.compare) return;
      settle({ ...settings, compare });
    },
    setIncludePending(on) {
      if (on === settings.includePending) return;
      settle({ ...settings, includePending: on });
    },
    setAccounts(accounts) {
      const whole = view.cube(queryOf({ ...settings, chosen: accounts }));
      settings = { ...settings, chosen: whole.accounts };
      if (whole.accounts.join() === state.accounts.join()) return;
      show(keeping(whole, settings, state.view) ?? whole, settings);
    },
    changes() {
      const { date, compare, includePending } = settings;
      return compare === undefined ? [] : view.changes({ date, compare, include_pending: includePending, accounts: state.accounts });
    },
    setView,
    back() {
      const previous = stepBack(state.view);
      if (previous !== state.view) setView(previous);
    },
    slice(options) {
      const { view: shown } = state;
      if (shown.mode === 'full') return undefined;
      const { date, compare, includePending } = settings;
      return view.slice({ date, include_pending: includePending, ...(compare !== undefined && { compare }), accounts: state.accounts, axis: shown.axis, id: shown.id, ...options });
    },
    setAutoRotate(on) {
      if (on === state.autoRotate) return;
      renderer?.setAutoRotate(on);
      change({ ...state, autoRotate: on });
    },
    setFrontLocked(on) {
      if (on === state.frontLocked) return;
      renderer?.setFrontLocked(on);
      change({ ...state, frontLocked: on });
    },
    resetCamera() {
      renderer?.resetCamera();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    subscribeHover(listener) {
      hoverListeners.add(listener);
      return () => void hoverListeners.delete(listener);
    },
    attach(canvas, appearance) {
      dispose();
      const result = createRenderer(canvas, appearance);
      if (!result.ok) return result;
      renderer = result.renderer;
      renderer.onHover((hit) => {
        const hover = hit === undefined ? undefined : nameHover(hit);
        for (const listener of [...hoverListeners]) listener(hover);
      });
      renderer.setAutoRotate(state.autoRotate);
      renderer.setFrontLocked(state.frontLocked);
      renderer.show(cube);
      return { ok: true };
    },
    dispose,
  };
}
