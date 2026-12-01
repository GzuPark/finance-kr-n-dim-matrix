import initQuery, { Matrix } from '@gzupark/matrix-engine-rust/query';
import initMain, { Engine, Matrix as EngineMatrix } from '@gzupark/matrix-engine-rust';
import data from '@gzupark/matrix-engine-rust/data';

await initQuery();
await initMain();
const engine = new Engine(new EngineMatrix(data), { date: '2026-01-01' });
document.body.textContent = JSON.stringify([new Matrix(data).taxonomy.accounts.length, engine.state.accounts]);
