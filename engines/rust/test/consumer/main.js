import init, { Matrix } from '@gzupark/matrix-engine-rust/query';
import data from '@gzupark/matrix-engine-rust/data';

await init();
document.body.textContent = JSON.stringify(new Matrix(data).taxonomy.accounts.length);
