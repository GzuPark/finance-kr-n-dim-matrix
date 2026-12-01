import init, { Engine, Matrix } from '@gzupark/matrix-engine-rust';
import type { CellResult } from '@gzupark/matrix-engine-rust';
import data from '@gzupark/matrix-engine-rust/data';

await init();
const matrix = new Matrix(data);
const result: CellResult = matrix.cell({ date: '2026-01-01', account: 'general', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' });
const engine = new Engine(matrix, { date: '2026-01-01' });
engine.dispose();
export { result };
