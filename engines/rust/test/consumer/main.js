import initQuery, { createMatrix } from '@gzupark/matrix-engine-rust/query';
import initMain, { createEngine, createMatrix as createEngineMatrix } from '@gzupark/matrix-engine-rust';
import data from '@gzupark/matrix-engine-rust/data';

await initQuery();
await initMain();
const engine = createEngine(createEngineMatrix(data), { date: '2026-01-01' });
document.body.textContent = JSON.stringify([createMatrix(data).taxonomy.accounts.length, engine.state.accounts]);
