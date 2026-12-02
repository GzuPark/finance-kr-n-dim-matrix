import init, { Engine, Matrix } from '@gzupark/matrix-engine-rust';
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
 * A choice of slice for each one the cube can pull out on the chosen axis, named from the taxonomy, a button to
 * pull it out and one to go back. The choices follow the cube as accounts change.
 */
function showViews(engine, matrix) {
  const axis = document.querySelector('#axis');
  const slice = document.querySelector('#slice');
  const viewing = document.querySelector('#viewing');
  const pull = document.querySelector('#pull');
  const face = document.querySelector('#face');
  const lock = document.querySelector('#lock');
  const names = { account: matrix.taxonomy.accounts, product: matrix.taxonomy.products, metric: matrix.taxonomy.metrics };
  const nameOf = (on, id) => names[on].find((member) => member.id === id)?.name ?? id;
  const modes = { full: '전체', slice: '단면', front: '정면' };
  const fill = () => {
    const chosen = slice.value;
    slice.replaceChildren(
      ...engine.cube.sliceable[axis.value].map((id) => Object.assign(document.createElement('option'), { value: id, textContent: nameOf(axis.value, id) })),
    );
    if ([...slice.options].some((option) => option.value === chosen)) slice.value = chosen;
    pull.disabled = slice.options.length === 0;
    face.disabled = pull.disabled;
  };
  /** The view shown last, so a change that keeps the view leaves the label, and an error in it, alone. */
  let shown;
  const show = ({ view }) => {
    const key = JSON.stringify(view);
    if (key === shown) return;
    shown = key;
    viewing.textContent = view.mode === 'full' ? modes.full : `${modes[view.mode]}: ${nameOf(view.axis, view.id)}`;
  };
  const tried = (change) => () => {
    try {
      change();
    } catch (error) {
      viewing.textContent = `보기를 바꾸지 못함: ${describe(error)}`;
    }
  };
  axis.addEventListener('change', fill);
  pull.addEventListener('click', tried(() => engine.setView({ mode: 'slice', axis: axis.value, id: slice.value })));
  face.addEventListener('click', tried(() => engine.setView({ mode: 'front', axis: axis.value, id: slice.value })));
  document.querySelector('#back').addEventListener('click', tried(() => engine.back()));
  lock.checked = engine.state.frontLocked;
  lock.addEventListener('change', () => {
    tried(() => engine.setFrontLocked(lock.checked))();
    // A lock the engine did not take is unticked back to what it holds.
    lock.checked = engine.state.frontLocked;
  });
  engine.subscribe((state) => {
    fill();
    show(state);
    lock.checked = state.frontLocked;
  });
  fill();
  show(engine.state);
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
  const matrix = new Matrix(data);
  const engine = new Engine(matrix, { date: today() });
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
