import init, { createEngine, createMatrix, createView, QueryError } from '@gzupark/matrix-engine-rust';
import data from '@gzupark/matrix-engine-rust/data';

// The page shows what the TypeScript check page shows, from the same URL args, so the two engines can be
// compared side by side. RUST_ENGINE.md "확인 페이지".

const TONE_NAME = { value: '값 있음', exempt: '비과세', deferred: '과세이연', allowed: '거래 가능', pending: '정부안' };
// The package has no public colours, so these repeat the renderer's `palette::color` and `palette::selected`.
const TONE_COLOR = { value: '#56b4e9', exempt: '#009e73', deferred: '#e69f00', allowed: '#9aa5b1', pending: '#cc79a7' };
const SELECTED = { dark: '#ff3b3b', light: '#d4001a' };
const AXIS_NAME = { account: '계좌', product: '상품', metric: '항목' };
const TIP_OFFSET = 14;

const element = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const status = element('status');
const problem = element('problem');
const canvas = element('canvas');

/**
 * The canvas as a host page might give it, by `?canvas=`: sized by CSS to fill the stage (the default), with no
 * CSS size, hidden when attached and shown a second later, or with padding inside its border box.
 */
const layout = params.get('canvas');
if (layout === 'unstyled') canvas.classList.add('unstyled');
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

/** The engine on `?date=`, or on today when it is absent or not a date the engine takes. */
function engineOn(matrix, date) {
  if (date === null) return createEngine(matrix, { date: today() });
  try {
    return createEngine(matrix, { date });
  } catch (error) {
    if (!(error instanceof QueryError)) throw error;
    const note = element('note');
    note.textContent = `?date=${date} 는 올바른 날짜가 아니어서 오늘로 봅니다`;
    note.hidden = false;
    return createEngine(matrix, { date: today() });
  }
}

function showLegend(theme) {
  element('legend').innerHTML = Object.entries(TONE_NAME)
    .map(([tone, name]) => `<span><span class="swatch" style="background:${TONE_COLOR[tone]}"></span>${name}</span>`)
    .join(' ');
  document.documentElement.style.setProperty('--selected', SELECTED[theme]);
}

/** A checkbox per account of the data, checked for those in the cube, even after the engine refuses a change. */
function showAccounts(engine, matrix) {
  const boxes = matrix.taxonomy.accounts.map(({ id, name }) => {
    const label = document.createElement('label');
    const input = Object.assign(document.createElement('input'), { type: 'checkbox', value: id });
    label.append(input, ` ${name}`);
    element('accounts').append(label, ' ');
    return input;
  });
  const sync = ({ accounts }) => {
    for (const box of boxes) box.checked = accounts.includes(box.value);
  };
  element('accounts').addEventListener('change', () => {
    problem.textContent = '';
    try {
      engine.setAccounts(boxes.filter((box) => box.checked).map((box) => box.value));
    } catch (error) {
      problem.textContent = `계좌를 바꾸지 못함: ${describe(error)}`;
      sync(engine.state);
    }
  });
  engine.subscribe(sync);
  sync(engine.state);
}

/** The names and value of the cell under the mouse, next to the mouse and inside the stage. */
function showHover(engine) {
  const tip = element('tip');
  const stage = element('stage');
  engine.subscribeHover((hover) => {
    tip.classList.toggle('shown', hover !== undefined);
    if (hover === undefined) return;
    const rows = [
      ['계좌', hover.account.name],
      ...(hover.product === undefined ? [] : [['상품', hover.product.name]]),
      ['항목', hover.metric.name],
      ...(hover.text === '' ? [] : [['값', hover.text]]),
    ];
    tip.replaceChildren(
      ...rows.map(([title, name]) => {
        const row = document.createElement('div');
        row.append(Object.assign(document.createElement('dt'), { textContent: title }), Object.assign(document.createElement('dd'), { textContent: name }));
        return row;
      }),
    );
    const { offsetWidth: width, offsetHeight: height } = tip;
    const left = hover.x + TIP_OFFSET + width > stage.clientWidth ? hover.x - TIP_OFFSET - width : hover.x + TIP_OFFSET;
    const top = hover.y + TIP_OFFSET + height > stage.clientHeight ? hover.y - TIP_OFFSET - height : hover.y + TIP_OFFSET;
    tip.style.left = `${Math.max(0, left)}px`;
    tip.style.top = `${Math.max(0, top)}px`;
  });
}

/**
 * The view controls, the slice's tables and the selected cell. A table cell selects its cell, and everything
 * follows the engine's state. The first view comes from `?view=slice|front&axis=&id=`.
 */
function showViews(engine, matrix) {
  const axisBox = element('axis');
  const memberBox = element('member');
  const frontBox = element('front');
  const lockBox = element('front-locked');
  const backButton = element('back');
  const tables = element('tables');
  const pickedBox = element('picked');
  const values = createView(matrix);
  const names = {
    account: new Map(matrix.taxonomy.accounts.map(({ id, name }) => [id, name])),
    product: new Map(matrix.taxonomy.products.map(({ id, name }) => [id, name])),
    metric: new Map(matrix.taxonomy.metrics.map(({ id, name }) => [id, name])),
  };
  const membersOf = (axis) => engine.cube.sliceable[axis].map((id) => ({ id, name: names[axis].get(id) ?? id }));
  const options = (axis) => (axis === '' ? [] : membersOf(axis).map(({ id, name }) => new Option(name, id)));

  axisBox.append(new Option('전체', ''), ...Object.entries(AXIS_NAME).map(([axis, name]) => new Option(name, axis)));

  const showPicked = () => {
    const cell = engine.state.selection;
    if (cell === undefined) {
      pickedBox.textContent = '선택한 칸 없음';
      return;
    }
    const { text } = values.display({ date: engine.state.date, account: cell.account, ...(cell.product !== undefined && { product: cell.product }), metric: cell.metric });
    const parts = [names.account.get(cell.account) ?? cell.account, ...(cell.product === undefined ? [] : [names.product.get(cell.product) ?? cell.product]), names.metric.get(cell.metric) ?? cell.metric];
    pickedBox.textContent = `선택한 칸: ${parts.join(' / ')}${text === '' ? '' : ` = ${text}`}`;
  };

  const sameRef = (a, b) => a !== undefined && a.account === b.account && a.product === b.product && a.metric === b.metric;

  /** What a table cell stands for: its row, its column and the slice's own axis. The plate has no product. */
  const refOf = (slice, table, row, column, plate) => {
    const at = { [slice.axis]: slice.id, [table.rowAxis]: table.rows[row]?.id, [table.columnAxis]: table.columns[column]?.id };
    return { account: at.account ?? '', ...(!plate && at.product !== undefined && { product: at.product }), metric: at.metric ?? '' };
  };

  /** The engine refuses a cell that is dimmed or not in the cube, and the page leaves the selection as it was. */
  const pick = (ref) => {
    try {
      engine.select(ref);
    } catch (error) {
      if (!(error instanceof QueryError)) throw error;
    }
  };

  const tableOf = (title, slice, table, plate) => {
    const box = document.createElement('div');
    const grid = document.createElement('table');
    grid.insertRow().append(document.createElement('th'), ...table.columns.map(({ name }) => Object.assign(document.createElement('th'), { textContent: name })));
    table.rows.forEach(({ name }, row) => {
      const line = grid.insertRow();
      line.append(Object.assign(document.createElement('th'), { textContent: name }));
      (table.cells[row] ?? []).forEach((cell, column) => {
        const entry = line.insertCell();
        entry.textContent = cell.text;
        const ref = refOf(slice, table, row, column, plate);
        entry.classList.toggle('picked', sameRef(engine.state.selection, ref));
        entry.addEventListener('click', () => pick(ref));
        if (cell.kind !== 'blank' && cell.marks !== undefined) entry.append(Object.assign(document.createElement('sup'), { textContent: cell.marks.join(',') }));
      });
    });
    box.append(Object.assign(document.createElement('h2'), { textContent: title }), grid);
    return box;
  };

  const showSlice = (slice) => {
    tables.hidden = slice === undefined;
    if (slice === undefined) return tables.replaceChildren();
    const notes = document.createElement('ol');
    for (const text of slice.footnotes) notes.append(Object.assign(document.createElement('li'), { textContent: text }));
    tables.replaceChildren(
      ...(slice.combination === undefined ? [] : [tableOf('조합 항목', slice, slice.combination, false)]),
      ...(slice.account === undefined ? [] : [tableOf('계좌 단위 항목', slice, slice.account, true)]),
      notes,
    );
  };

  const sync = () => {
    const { view } = engine.state;
    axisBox.value = view.mode === 'full' ? '' : view.axis;
    memberBox.replaceChildren(...options(view.mode === 'full' ? '' : view.axis));
    memberBox.disabled = view.mode === 'full';
    if (view.mode !== 'full') memberBox.value = view.id;
    frontBox.disabled = view.mode === 'full';
    frontBox.checked = view.mode === 'front';
    lockBox.checked = engine.state.frontLocked;
    backButton.disabled = view.mode === 'full';
    showSlice(engine.slice());
    showPicked();
  };

  const request = (view) => {
    try {
      engine.setView(view);
    } catch (error) {
      if (!(error instanceof QueryError)) throw error;
    }
    sync();
  };

  const chosen = () => {
    const axis = axisBox.value;
    if (axis === '') return { mode: 'full' };
    const id = memberBox.value || membersOf(axis)[0]?.id;
    return id === undefined ? { mode: 'full' } : { mode: frontBox.checked ? 'front' : 'slice', axis, id };
  };

  axisBox.addEventListener('change', () => {
    memberBox.replaceChildren(...options(axisBox.value));
    request(chosen());
  });
  memberBox.addEventListener('change', () => request(chosen()));
  frontBox.addEventListener('change', () => request(chosen()));
  lockBox.addEventListener('change', () => engine.setFrontLocked(lockBox.checked));
  backButton.addEventListener('click', () => engine.back());
  engine.subscribe(sync);

  const wanted = { mode: params.get('view'), axis: params.get('axis'), id: params.get('id') };
  if ((wanted.mode === 'slice' || wanted.mode === 'front') && wanted.axis in AXIS_NAME && wanted.id !== null) {
    request({ mode: wanted.mode, axis: wanted.axis, id: wanted.id });
  }
  sync();
}

/** Buttons that select through the API: the first cell with no block that the cube can select, and none. */
function showSelectButtons(engine) {
  const tried = (change) => () => {
    problem.textContent = '';
    try {
      change();
    } catch (error) {
      problem.textContent = `고르지 못함: ${describe(error)}`;
    }
  };
  element('select-empty').addEventListener(
    'click',
    tried(() => {
      const cell = engine.cube.cells.find((each) => each.look.shape === 'empty' && !each.dimmed);
      if (cell === undefined) throw new Error('블록 없는 칸이 없음');
      engine.select({ account: cell.account, ...(cell.product !== undefined && { product: cell.product }), metric: cell.metric });
    }),
  );
  element('unselect').addEventListener('click', tried(() => engine.select(null)));
}

try {
  await init();
  const matrix = createMatrix(data);
  const engine = engineOn(matrix, params.get('date'));
  const theme = params.get('theme') === 'light' ? 'light' : 'dark';
  const background = params.get('background') === 'filled' ? 'filled' : 'transparent';
  document.documentElement.dataset.theme = theme;
  if (params.get('backdrop') === 'stripes') document.documentElement.dataset.backdrop = 'stripes';
  showLegend(theme);
  try {
    const attached = engine.attach(canvas, { theme, background });
    status.textContent = attached.ok ? 'attached' : `3D 를 쓸 수 없음: ${attached.reason}`;
    status.dataset.result = JSON.stringify(attached);
    if (!attached.ok) element('message').classList.add('shown');
  } catch (error) {
    status.textContent = `붙이지 못함: ${describe(error)}`;
  }
  showAccounts(engine, matrix);
  const rotate = element('rotate');
  rotate.checked = engine.state.autoRotate;
  rotate.addEventListener('change', () => engine.setAutoRotate(rotate.checked));
  element('reset').addEventListener('click', () => engine.resetCamera());
  showHover(engine);
  showViews(engine, matrix);
  showSelectButtons(engine);
} catch (error) {
  status.textContent = `시작하지 못함: ${describe(error)}`;
}
