import init, { Engine, Matrix } from '@gzupark/matrix-engine-rust';
import data from '@gzupark/matrix-engine-rust/data';

const status = document.querySelector('#status');

await init();
const engine = new Engine(new Matrix(data), { date: new Date().toISOString().slice(0, 10) });
const attached = engine.attach(document.querySelector('#cube'));
status.textContent = attached.ok ? 'attached' : `3D 를 쓸 수 없음: ${attached.reason}`;
status.dataset.result = JSON.stringify(attached);
