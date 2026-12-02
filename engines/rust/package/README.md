# @gzupark/matrix-engine-rust

한국의 계좌, 상품, 세금, 수수료 규칙을 조회하는 엔진입니다. Rust로 만들고 WebAssembly로 빌드했습니다.

## 설치

GitHub Releases에 붙은 묶음을 URL로 설치합니다. `<버전>`을 설치할 버전으로 바꿉니다.

```sh
npm install https://github.com/GzuPark/finance-kr-n-dim-matrix/releases/download/rust-v<버전>/gzupark-matrix-engine-rust-<버전>.tgz
pnpm add https://github.com/GzuPark/finance-kr-n-dim-matrix/releases/download/rust-v<버전>/gzupark-matrix-engine-rust-<버전>.tgz
```

버전은 URL에 있고, lockfile이 묶음의 무결성 값을 적습니다.

## 쓰기

```js
import init, { createMatrix, createView } from '@gzupark/matrix-engine-rust/query';
import data from '@gzupark/matrix-engine-rust/data';

await init();
const matrix = createMatrix(data);
const query = { date: '2026-01-01', account: 'general', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' };
const cell = matrix.cell(query);
const shown = createView(matrix).display(query);
```

엔진은 `.` 진입점에 있습니다. 조회만 쓰면 `./query`를 가져와 더 작은 wasm을 받습니다.

```js
import init, { createEngine, createMatrix } from '@gzupark/matrix-engine-rust';
import data from '@gzupark/matrix-engine-rust/data';

await init();
const engine = createEngine(createMatrix(data), { date: '2026-01-01' });
const stop = engine.subscribe((state) => console.log(state.accounts));
engine.setAccounts(['general']);
stop();
engine.dispose();
engine.free();
```

- `init()`이 끝난 뒤에 다른 것을 부릅니다.
- 공개 API는 TypeScript 엔진(`@gzupark/matrix-engine`)과 같습니다. 남긴 차이는 저장소의 `docs/architecture/RUST_ENGINE.md` "TypeScript 엔진과 같은 공개 API"에 있습니다.
- `dispose()`는 그리기만 뗍니다. 엔진은 그대로 쓰고 다시 `attach`할 수 있습니다. 여러 번 불러도 됩니다. 엔진을 풀려면 그 뒤에 `free()`나 `using`(`[Symbol.dispose]()`)을 씁니다.
- 오류는 진입점이 내보내는 `DataError`, `QueryError` class입니다. `instanceof`로 가리고, `problems`에 문제의 목록이 있습니다. 두 진입점의 class는 서로 다르므로 가져온 진입점의 class로 가립니다.
- TypeScript에서는 `lib`에 `esnext`를 넣거나 `skipLibCheck`를 켭니다. 선언 파일이 `Symbol.dispose`를 씁니다.
- 다 쓴 객체에는 `free()`를 부릅니다. 가비지 수집이 푸는 것에 기대지 않습니다.

설치, 쓰는 방법, 데이터는 저장소의 `docs/architecture/RUST_PACKAGE.md`에 있습니다. https://github.com/GzuPark/finance-kr-n-dim-matrix
