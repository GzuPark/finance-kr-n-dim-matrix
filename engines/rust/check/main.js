import init, { Engine, Matrix } from '@gzupark/matrix-engine-rust';
import data from '@gzupark/matrix-engine-rust/data';

const status = document.querySelector('#status');

/** Today in the viewer's time zone, as `YYYY-MM-DD`. */
const today = () => new Date().toLocaleDateString('sv-SE');

try {
  await init();
  const engine = new Engine(new Matrix(data), { date: today() });
  const attached = engine.attach(document.querySelector('#cube'));
  status.textContent = attached.ok ? 'attached' : `3D 를 쓸 수 없음: ${attached.reason}`;
  status.dataset.result = JSON.stringify(attached);
} catch (error) {
  const problems = (error.problems ?? []).map((problem) => problem.message).join(' / ');
  status.textContent = `시작하지 못함: ${error.name}: ${problems || error.message}`;
}
