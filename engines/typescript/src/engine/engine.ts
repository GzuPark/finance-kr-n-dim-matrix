import { QueryError } from '../query/index.ts';
import type { Matrix } from '../query/index.ts';
import { createRenderer } from '../renderer/index.ts';
import type { Appearance, Renderer } from '../renderer/index.ts';
import { createView, readCellRef } from '../view/index.ts';
import type { CellRef, CubeCell, CubeModel, CubeView, SelectableSituation, Slice } from '../view/index.ts';
import { hoverNamer, hoverRelay, valueText } from './hover.ts';
import type { CubeHover } from './hover.ts';
import { sameCell, sameView, stepBack } from './view-state.ts';

export type EngineState = {
  readonly date: string;
  /** The accounts in the cube, in taxonomy order. */
  readonly accounts: readonly string[];
  readonly autoRotate: boolean;
  /** In the front view, dragging does not turn the camera. On at first. */
  readonly frontLocked: boolean;
  /** What part of the cube is looked at. */
  readonly view: CubeView;
  /** The cell that is picked. Absent when none is. It is never a dimmed cell or one the cube lacks. */
  readonly selection?: CellRef;
};

const refOf = ({ account, product, metric }: CubeCell): CellRef => ({ account, ...(product !== undefined && { product }), metric });

export type AttachResult = { readonly ok: true } | { readonly ok: false; readonly reason: 'webgl_unavailable' };

export type Engine = {
  /** A new value after every change, never mutated in place. */
  readonly state: EngineState;
  /** What the cube shows now. */
  readonly cube: CubeModel;
  /** Throws `QueryError` for an unknown account and then changes nothing. */
  setAccounts(accounts: readonly string[]): void;
  /** Looks at the whole cube, a slice pulled out of it, or a slice head-on. Throws `QueryError` for a view the cube lacks and then changes nothing. */
  setView(view: CubeView): void;
  /** Steps out of the front into its slice, and out of a slice into the whole cube. In the whole cube it does nothing. */
  back(): void;
  /** The values of the slice that is looked at, or `undefined` for the whole cube. The state's date and accounts. */
  slice(options?: { readonly situation?: SelectableSituation }): Slice | undefined;
  /**
   * Picks a cell, or clears the pick with `undefined`. Picking the cell that is picked does nothing. Throws
   * `QueryError` for a cell that cannot be picked in this view (the cube lacks it, or it is dimmed) and then changes
   * nothing. A change of accounts or view that leaves the picked cell unpickable clears it in the same notification.
   */
  select(cell: CellRef | null | undefined): void;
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

/** The cell as a message names it: `cell of account "a", product "p" and metric "m"`. */
const describe = ({ account, product, metric }: CellRef): string =>
  `cell of account ${JSON.stringify(account)}${product === undefined ? '' : `, product ${JSON.stringify(product)}`} and metric ${JSON.stringify(metric)}`;

/** Throws `QueryError` when `date` is not a day the query accepts. */
export function createEngine(matrix: Matrix, options: { readonly date: string }): Engine {
  const view = createView(matrix);
  const { date } = options;
  let cube = view.cube({ date });
  let state: EngineState = { date, accounts: cube.accounts, autoRotate: false, frontLocked: true, view: cube.view };
  let renderer: Renderer | undefined;
  const listeners = new Set<(state: EngineState) => void>();
  const hoverListeners = new Set<(hover: CubeHover | undefined) => void>();
  const nameHover = hoverNamer(matrix.taxonomy, valueText(view, date));

  const change = (next: EngineState): void => {
    state = next;
    for (const listener of [...listeners]) listener(state);
  };

  const dispose = (): void => {
    renderer?.dispose();
    renderer = undefined;
  };

  /** Shows the cube of `next` and tells the listeners. */
  const show = (next: CubeModel, changes: Partial<EngineState>): void => {
    cube = next;
    renderer?.show(cube);
    const { selection: _before, ...rest } = state;
    const selected = next.cells.find((cell) => cell.selected);
    change({ ...rest, ...changes, view: next.view, ...(selected !== undefined && { selection: refOf(selected) }) });
  };

  /** `whole` shown in `wanted`, or `undefined` when the cube no longer has that account, product or metric to slice. */
  const keeping = (whole: CubeModel, wanted: CubeView): CubeModel | undefined =>
    wanted.mode !== 'full' && whole.sliceable[wanted.axis].includes(wanted.id) ? view.cube({ date, accounts: whole.accounts, view: wanted, ...picked() }) : undefined;

  /** The query field that keeps the picked cell in a new cube, which marks it only if the cell is still pickable there. */
  const picked = () => (state.selection === undefined ? {} : { selection: state.selection });

  const setView = (wanted: CubeView): void => {
    const next = view.cube({ date, accounts: state.accounts, view: wanted, ...picked() });
    if (sameView(next.view, state.view)) return;
    show(next, {});
  };

  const select = (given: CellRef | null | undefined): void => {
    const cell = given === null || given === undefined ? undefined : readCellRef(given);
    if (given !== null && given !== undefined && cell === undefined) {
      throw new QueryError([{ code: 'invalid_argument', key: 'cell', expected: 'CellRef', message: 'cell must be a CellRef' }]);
    }
    const next = view.cube({ date, accounts: state.accounts, view: state.view, ...(cell !== undefined && { selection: cell }) });
    const selected = next.cells.find((candidate) => candidate.selected);
    if (cell !== undefined && selected === undefined) {
      throw new QueryError([{ code: 'not_selectable', ...cell, message: `${describe(cell)} cannot be selected` }]);
    }
    const same = selected === undefined ? state.selection === undefined : state.selection !== undefined && sameCell(state.selection, selected);
    if (!same) show(next, {});
  };

  return {
    get state() {
      return state;
    },
    get cube() {
      return cube;
    },
    setAccounts(accounts) {
      const whole = view.cube({ date, accounts, ...picked() });
      if (whole.accounts.join() === state.accounts.join()) return;
      show(keeping(whole, state.view) ?? whole, { accounts: whole.accounts });
    },
    setView,
    back() {
      const previous = stepBack(state.view);
      if (previous !== state.view) setView(previous);
    },
    select,
    slice(options) {
      const { view: shown } = state;
      if (shown.mode === 'full') return undefined;
      return view.slice({ date, accounts: state.accounts, axis: shown.axis, id: shown.id, ...options });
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
      renderer.onHover(hoverRelay(nameHover, hoverListeners));
      renderer.onPick(select);
      renderer.setAutoRotate(state.autoRotate);
      renderer.setFrontLocked(state.frontLocked);
      renderer.show(cube);
      return { ok: true };
    },
    dispose,
  };
}
