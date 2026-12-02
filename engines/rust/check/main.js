import init, { createEngine, createMatrix } from '@gzupark/matrix-engine-rust';
import data from '@gzupark/matrix-engine-rust/data';

const status = document.querySelector('#status');
const accounts = document.querySelector('#accounts');
const canvas = document.querySelector('#cube');

/**
 * The canvas as a host page might give it, by `?canvas=`: sized by CSS to follow the window (the default), with
 * no CSS size, hidden when attached and shown a second later, or with padding inside its border box.
 */
const layout = new URLSearchParams(location.search).get('canvas');
if (layout !== 'unstyled') canvas.classList.add('fill');
if (layout === 'padded') canvas.classList.add('padded');
if (layout === 'hidden') {
  canvas.style.display = 'none';
  setTimeout(() => (canvas.style.display = ''), 1000);
}

/** What an error says, with the problems an engine error carries. */
const describe = (error) => {
  const problems = (error.problems ?? []).map((problem) => problem.message).join(' / ');
  return `${error.name}: ${problems || error.message}`;
};

/** Today in the viewer's time zone, as `YYYY-MM-DD`. */
const today = () => new Date().toLocaleDateString('sv-SE');

/** A checkbox per account of the data, checked for those in the cube. */
function showAccounts(engine, matrix) {
  const inCube = new Set(engine.state.accounts);
  for (const { id, name } of matrix.taxonomy.accounts) {
    const label = document.createElement('label');
    const box = Object.assign(document.createElement('input'), { type: 'checkbox', value: id });
    box.checked = inCube.has(id);
    label.append(box, ` ${name}`);
    accounts.append(label);
  }
  accounts.addEventListener('change', () => {
    const checked = [...accounts.querySelectorAll('input:checked')].map((box) => box.value);
    try {
      engine.setAccounts(checked);
    } catch (error) {
      status.textContent = `계좌를 바꾸지 못함: ${describe(error)}`;
    }
  });
}

/**
 * A choice of slice for each one the cube can pull out on the chosen axis, named from the taxonomy, after one for
 * the full cube, and a box for the front of the chosen slice. A choice goes to its view at once, and the choices
 * follow the engine's view: after going back, after accounts change, and after a view the engine refused.
 */
function showViews(engine, matrix) {
  const axis = document.querySelector('#axis');
  const slice = document.querySelector('#slice');
  const front = document.querySelector('#front');
  const back = document.querySelector('#back');
  const viewing = document.querySelector('#viewing');
  const lock = document.querySelector('#lock');
  const names = { account: matrix.taxonomy.accounts, product: matrix.taxonomy.products, metric: matrix.taxonomy.metrics };
  const nameOf = (on, id) => names[on].find((member) => member.id === id)?.name ?? id;
  const modes = { full: '전체', slice: '단면', front: '정면' };
  const option = (value, text) => Object.assign(document.createElement('option'), { value, textContent: text });
  const fill = () =>
    slice.replaceChildren(option('', modes.full), ...engine.cube.sliceable[axis.value].map((id) => option(id, nameOf(axis.value, id))));
  /** The view the choices ask for. */
  const chosen = () => (slice.value === '' ? { mode: 'full' } : { mode: front.checked ? 'front' : 'slice', axis: axis.value, id: slice.value });
  /** The view shown last, so a change that keeps the view leaves the label, and an error in it, alone. */
  let shown;
  const sync = ({ view, frontLocked }) => {
    if (view.mode !== 'full') axis.value = view.axis;
    fill();
    slice.value = view.mode === 'full' ? '' : view.id;
    front.checked = view.mode === 'front';
    front.disabled = view.mode === 'full';
    back.disabled = view.mode === 'full';
    lock.checked = frontLocked;
    const key = JSON.stringify(view);
    if (key === shown) return;
    shown = key;
    viewing.textContent = view.mode === 'full' ? modes.full : `${modes[view.mode]}: ${nameOf(view.axis, view.id)}`;
  };
  /** Makes the change, shows why the engine refused it, and puts the choices back to the engine's view. */
  const tried = (change) => () => {
    try {
      change();
    } catch (error) {
      viewing.textContent = `보기를 바꾸지 못함: ${describe(error)}`;
    }
    sync(engine.state);
  };
  const go = tried(() => engine.setView(chosen()));
  axis.addEventListener('change', () => {
    fill();
    // On a new axis, the full cube stays, and a slice view goes to the axis's first slice.
    if (engine.state.view.mode === 'full') return;
    slice.value = slice.options[1]?.value ?? '';
    go();
  });
  slice.addEventListener('change', go);
  front.addEventListener('change', go);
  back.addEventListener('click', tried(() => engine.back()));
  lock.addEventListener('change', tried(() => engine.setFrontLocked(lock.checked)));
  engine.subscribe(sync);
  sync(engine.state);
}

/**
 * The selected cell by its names, whether a tap or the API chose it, and buttons that select through the API: the
 * first cell with no block that the cube can select, and none.
 */
function showSelection(engine, matrix) {
  const selection = document.querySelector('#selection');
  const { accounts, products, metrics } = matrix.taxonomy;
  const nameOf = (items, id) => items.find((item) => item.id === id)?.name ?? id;
  const show = ({ selection: cell }) => {
    selection.textContent =
      cell === undefined
        ? '없음'
        : [nameOf(accounts, cell.account), cell.product && nameOf(products, cell.product), nameOf(metrics, cell.metric)].filter(Boolean).join(' · ');
  };
  const tried = (change) => () => {
    try {
      change();
    } catch (error) {
      selection.textContent = `고르지 못함: ${describe(error)}`;
    }
  };
  document.querySelector('#select-empty').addEventListener(
    'click',
    tried(() => {
      const cell = engine.cube.cells.find((each) => each.look.shape === 'empty' && !each.dimmed);
      if (cell === undefined) throw new Error('블록 없는 칸이 없음');
      engine.select({ account: cell.account, ...(cell.product !== undefined && { product: cell.product }), metric: cell.metric });
    }),
  );
  document.querySelector('#unselect').addEventListener('click', tried(() => engine.select(null)));
  engine.subscribe(show);
  show(engine.state);
}

/** The names and value of the cell under the mouse, next to the mouse. */
function showHover(engine) {
  const tip = document.querySelector('#hover');
  engine.subscribeHover((hover) => {
    tip.hidden = hover === undefined;
    if (hover === undefined) return;
    const names = [hover.account, hover.product, hover.metric].filter(Boolean).map(({ name }) => name);
    tip.textContent = `${names.join(' · ')}: ${hover.text || '(비어 있음)'}`;
    tip.style.left = `${canvas.offsetLeft + hover.x + 12}px`;
    tip.style.top = `${canvas.offsetTop + hover.y + 12}px`;
  });
}

try {
  await init();
  const matrix = createMatrix(data);
  const engine = createEngine(matrix, { date: today() });
  const theme = document.querySelector('#theme');
  const background = document.querySelector('#background');
  /** Attaches again in the chosen look. The page takes the theme too, so a transparent background shows it. */
  const attach = () => {
    document.body.dataset.theme = theme.value;
    try {
      const attached = engine.attach(canvas, { theme: theme.value, background: background.value });
      status.textContent = attached.ok ? 'attached' : `3D 를 쓸 수 없음: ${attached.reason}`;
      status.dataset.result = JSON.stringify(attached);
    } catch (error) {
      status.textContent = `붙이지 못함: ${describe(error)}`;
    }
  };
  attach();
  theme.addEventListener('change', attach);
  background.addEventListener('change', attach);
  showHover(engine);
  showSelection(engine, matrix);
  showAccounts(engine, matrix);
  showViews(engine, matrix);
  document.querySelector('#reset').addEventListener('click', () => engine.resetCamera());
  const spin = document.querySelector('#spin');
  spin.checked = engine.state.autoRotate;
  spin.addEventListener('change', () => engine.setAutoRotate(spin.checked));
} catch (error) {
  status.textContent = `시작하지 못함: ${describe(error)}`;
}
