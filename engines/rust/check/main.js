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
  showAccounts(engine, matrix);
  document.querySelector('#reset').addEventListener('click', () => engine.resetCamera());
  const spin = document.querySelector('#spin');
  spin.checked = engine.state.autoRotate;
  spin.addEventListener('change', () => engine.setAutoRotate(spin.checked));
} catch (error) {
  status.textContent = `시작하지 못함: ${describe(error)}`;
}
