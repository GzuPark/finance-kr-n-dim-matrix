# @gzupark/matrix-engine-rust

한국의 계좌, 상품, 세금, 수수료 규칙을 조회하고 3D 큐브와 표로 보이는 엔진입니다. Rust로 만들고 WebAssembly로 빌드했습니다. 브라우저에서 씁니다.

이 문서의 `js` 예는 모두 저장소의 `pnpm test`가 설치한 패키지로 실행합니다. 예에 쓴 날짜와 ID는 부르는 모양을 보이려는 것이고, 조회 결과의 값은 데이터에서 나옵니다.

## 설치

GitHub Releases에 붙은 묶음을 URL로 설치합니다. 아래 URL은 언제나 가장 최근에 낸 버전을 줍니다.

npm으로 설치합니다.

```sh
npm install https://github.com/GzuPark/finance-kr-n-dim-matrix/releases/latest/download/gzupark-matrix-engine-rust.tgz
```

pnpm으로 설치합니다.

```sh
pnpm add https://github.com/GzuPark/finance-kr-n-dim-matrix/releases/latest/download/gzupark-matrix-engine-rust.tgz
```

lockfile은 이 URL과 설치한 묶음의 무결성 값을 적습니다. 새 버전이 나오면 같은 URL의 묶음이 바뀌므로, 캐시가 빈 곳에서 lockfile대로 설치하면 무결성 검사에서 멈춥니다. 그때는 위 명령을 다시 실행해 새 버전으로 올립니다. 버전을 고정하려면 [Releases](https://github.com/GzuPark/finance-kr-n-dim-matrix/releases)에서 고른 버전의 묶음 URL로 설치합니다. 그 URL의 묶음은 바뀌지 않습니다.

## 진입점

| 진입점 | 담긴 것 |
|---|---|
| `@gzupark/matrix-engine-rust` | 조회, 표, 3D 큐브 |
| `@gzupark/matrix-engine-rust/query` | 조회와 표. 렌더러가 없어 wasm이 작음 |
| `@gzupark/matrix-engine-rust/data` | 엔진에 넘길 데이터. 이 패키지와 같은 때에 묶은 것 |

3D를 쓰지 않으면 `./query`를 가져옵니다. 번들러는 가져온 진입점의 wasm만 결과물에 넣습니다.

## 조회하기

```js
import init, { createMatrix, createView } from '@gzupark/matrix-engine-rust/query';
import data from '@gzupark/matrix-engine-rust/data';

await init();
const matrix = createMatrix(data);
const query = { date: '2026-01-01', account: 'general', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' };

const cell = matrix.cell(query);
console.log(cell.status, cell.entries);

const view = createView(matrix);
const shown = view.display(query);
console.log(shown.text, shown.footnotes);

view.free();
matrix.free();
```

- `init()`을 기다린 뒤에 다른 것을 부릅니다. `init()`은 JS 파일 옆의 wasm을 `import.meta.url`로 찾습니다. wasm을 다른 곳에 두면 `init({ module_or_path: url })`로 위치를 넘깁니다.
- `createMatrix`에는 `./data`의 값을 그대로 넘깁니다. 모양은 `{ taxonomy, sources, rules }`이고, 각 값은 데이터 파일을 `JSON.parse`한 값입니다. 받치는 데이터는 같은 패키지의 `./data`뿐입니다.
- `cell`은 규칙의 항목을 그대로 돌려줍니다. `display`는 화면의 칸 하나에 쓸 글(`text`)과 각주(`footnotes`)를 돌려줍니다.
- 계좌, 상품, 항목의 ID와 이름은 `matrix.taxonomy`에 있습니다.

## 표 만들기

`view.slice`는 단면 하나를 표로 돌려줍니다. 아래는 계좌 하나의 단면을 HTML 표로 만듭니다.

```js
import init, { createMatrix, createView } from '@gzupark/matrix-engine-rust/query';
import data from '@gzupark/matrix-engine-rust/data';

await init();
const matrix = createMatrix(data);
const view = createView(matrix);
const slice = view.slice({ date: '2026-01-01', axis: 'account', id: 'general' });

const escape = (text) => text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const tableHtml = (table) => {
  const head = table.columns.map((column) => `<th>${escape(column.name)}</th>`).join('');
  const body = table.rows.map((row, r) => {
    const cells = table.cells[r].map((cell) => {
      const marks = cell.marks ? `<sup>${cell.marks.join(',')}</sup>` : '';
      return `<td>${escape(cell.text)}${marks}</td>`;
    });
    return `<tr><th>${escape(row.name)}</th>${cells.join('')}</tr>`;
  });
  return `<table><tr><th></th>${head}</tr>${body.join('')}</table>`;
};

const tables = [slice.combination, slice.account].filter(Boolean).map(tableHtml);
const footnotes = slice.footnotes.map((text) => `<li>${escape(text)}</li>`);
document.querySelector('#table').innerHTML = `${tables.join('')}<ol>${footnotes.join('')}</ol>`;

view.free();
matrix.free();
```

- `axis`는 `'account'`, `'product'`, `'metric'` 가운데 하나이고, `id`는 그 축의 ID입니다.
- 단면에는 표가 둘까지 있습니다. `combination`은 계좌와 상품의 조합마다 매기는 항목이고, `account`는 계좌마다 매기는 항목입니다. 단면에 그런 항목이 없으면 그 표가 없습니다.
- 칸의 `marks`는 `footnotes`의 번호이고 1부터 셉니다. 두 표가 번호 하나를 함께 씁니다.
- 칸에 `pending: true`가 있으면 아직 시행되지 않은 정부안의 값입니다. `include_pending: true`로 물을 때만 나옵니다.

## canvas에 붙이기

`.` 진입점의 엔진은 상태(날짜, 계좌, 보기, 선택)를 가지고, canvas에 붙이면 그 상태를 3D 큐브로 그립니다.

```js
import init, { createEngine, createMatrix } from '@gzupark/matrix-engine-rust';
import data from '@gzupark/matrix-engine-rust/data';

await init();
const matrix = createMatrix(data);
const engine = createEngine(matrix, { date: '2026-01-01' });

const stop = engine.subscribe((state) => console.log(state.view, state.selection));
const stopHover = engine.subscribeHover((hover) => console.log(hover?.text));

const attached = engine.attach(document.querySelector('canvas'), { theme: 'light', background: 'filled' });
if (!attached.ok) {
  // 3D를 쓸 수 없으면 같은 엔진의 상태로 표를 보입니다.
  engine.setView({ mode: 'front', axis: 'account', id: 'general' });
  const slice = engine.slice();
  const rows = slice.combination.rows.map((row, r) => [row.name, ...slice.combination.cells[r].map((cell) => cell.text)]);
  console.log(attached.reason, rows);
}

stopHover();
stop();
engine.dispose();
engine.free();
matrix.free();
```

- 브라우저가 canvas에 WebGL2를 주지 않으면 `attach`는 던지지 않고 `{ ok: false, reason: 'webgl_unavailable' }`를 돌려줍니다. canvas나 모습이 틀린 값이면 `QueryError`를 던집니다. 이때도 엔진의 상태와 `slice()`는 그대로 씁니다. 표를 그리는 방법은 위 "표 만들기"와 같습니다.
- 두 번째 인자는 모습입니다. `theme`은 `'dark'`(기본)나 `'light'`, `background`는 `'transparent'`(기본)나 `'filled'`입니다.
- 마우스로 돌리고, 휠이나 두 손가락으로 확대합니다. 칸을 누르면 그 칸을 고르고, `subscribe`의 `state.selection`으로 알립니다.
- `setView`로 큐브 전체(`{ mode: 'full' }`), 빼낸 단면(`{ mode: 'slice', axis, id }`), 정면(`{ mode: 'front', axis, id }`)을 봅니다. `slice()`는 큐브 전체를 볼 때 `undefined`입니다.
- canvas의 크기는 CSS로 정합니다. 엔진이 CSS 크기와 화면의 픽셀 비율에 맞춰 그림의 크기를 맞춥니다.
- 붙어 있는 엔진은 canvas가 페이지에 있는 동안 스스로를 붙잡습니다. 엔진을 함수 안의 지역 변수로만 두어도 가비지 수집이 풀지 않고, 그리기가 이어집니다. canvas를 페이지에서 빼면 놓고, 다시 넣으면 다시 붙잡습니다.

## 없애기

위 예의 끝처럼 다 쓴 것을 차례로 풉니다.

1. `subscribe`와 `subscribeHover`가 돌려준 함수를 불러 듣기를 멈춥니다.
2. `engine.dispose()`로 그리기를 뗍니다. 엔진의 상태는 남고, 다시 `attach`할 수 있습니다. 여러 번 불러도 됩니다.
3. `free()`로 엔진, `Matrix`, `View`를 풉니다. `using` 선언(`[Symbol.dispose]()`)으로 풀어도 됩니다.

가비지 수집이 wasm의 객체를 푸는 것에 기대지 않습니다. 풀리는 것이 보장되지 않고, 듣는 함수가 엔진을 붙잡으면 풀리지 않습니다. 페이지에 있는 canvas에 붙은 엔진은 `dispose()`나 `free()` 전까지 풀리지 않습니다. SPA에서 화면을 바꾸거나 개발 서버가 모듈을 다시 불러 canvas가 페이지에서 빠지면 엔진은 붙잡음을 놓지만, 가비지 수집이 언제 풀지는 정해져 있지 않습니다. 그동안 WebGL context가 남고, 브라우저는 한 번에 살아 있는 WebGL context의 수를 제한해 넘으면 오래된 것을 버립니다. 그래서 canvas를 빼기 전에 `dispose()`합니다. 푼 객체를 다시 부르면 오류가 납니다.

## 오류 다루기

```js
import init, { createMatrix, DataError, QueryError } from '@gzupark/matrix-engine-rust/query';
import data from '@gzupark/matrix-engine-rust/data';

await init();
try {
  createMatrix({ ...data, taxonomy: 'not a parsed file' });
} catch (error) {
  if (!(error instanceof DataError)) throw error;
  console.log(error.problems.map((problem) => problem.code));
}

const matrix = createMatrix(data);
try {
  matrix.cell({ date: '2026-02-30', account: 'general', metric: 'sell_transaction_tax' });
} catch (error) {
  if (!(error instanceof QueryError)) throw error;
  for (const problem of error.problems) console.log(problem.code, problem.message);
}
matrix.free();
```

- 오류는 `DataError`와 `QueryError` 두 class입니다. 둘 다 `Error`를 이어받고, `problems`에 문제를 모두 담습니다. 문제마다 `code`와 `message`가 있습니다.
- 가져온 진입점의 class로 `instanceof`를 봅니다. `.`과 `./query`의 class는 서로 다릅니다.
- 데이터를 고칠 수 없는 쪽은 `DataError`를 보지 않아도 됩니다. 같은 패키지의 `./data`는 엔진이 받는 것을 `pnpm test`가 확인합니다.

`DataError`의 `code`입니다. `createMatrix`가 던집니다.

| `code` | 경우 |
|---|---|
| `invalid_json` | 글자가 JSON이 아님. JS의 값을 넘기면 나지 않음 |
| `unsupported_version` | 파일의 `schema_version`이 엔진이 읽는 판이 아님 |
| `malformed_file` | 파일이 객체가 아니거나, 항목이 규칙의 모양으로 읽히지 않음 |
| `duplicate_id` | 같은 ID가 둘 이상 |
| `unknown_component` | 규칙이 taxonomy에 없는 구성요소를 가리킴 |
| `unsupported_rate` | 비율이 엔진이 정확히 계산할 수 있는 자릿수나 크기를 넘음 |
| `unsupported_number` | 숫자가 엔진이 정확히 담을 수 있는 크기를 넘음 |
| `unsupported_rate_sum` | 칸 하나의 비율을 더한 값이 엔진이 계산할 수 있는 크기를 넘음 |

`QueryError`의 `code`입니다. 질의를 받는 메서드와 엔진의 상태를 바꾸는 메서드가 던집니다. 던진 메서드는 아무것도 바꾸지 않습니다.

| `code` | 경우 |
|---|---|
| `invalid_date` | 날짜가 `YYYY-MM-DD` 모양의 있는 날이 아님 |
| `unknown_id` | 데이터에 없는 계좌, 상품, 항목, 규칙, 출처의 ID |
| `product_not_allowed` | 계좌마다 매기는 항목에 상품을 넣음 |
| `product_required` | 조합마다 매기는 항목에 상품이 없음 |
| `invalid_argument` | 인자의 모양이나 타입이 틀림 |
| `not_in_cube` | 큐브에 없는 단면 |
| `not_selectable` | 큐브에서 고를 수 없는 칸 |

## 번들러 없이 쓰기

정적 사이트처럼 번들러가 없는 곳에서는 묶음을 풀어 정적 파일로 두고, 브라우저의 import map으로 가져옵니다.

묶음을 사이트의 정적 파일 폴더에 풉니다. 아래의 `static/vendor/matrix-engine-rust`는 예입니다.

```sh
mkdir -p static/vendor/matrix-engine-rust
curl -L https://github.com/GzuPark/finance-kr-n-dim-matrix/releases/latest/download/gzupark-matrix-engine-rust.tgz | tar -xz -C static/vendor/matrix-engine-rust --strip-components=1
```

- 폴더째 둡니다. JS가 옆의 wasm과 `snippets/`를 상대 경로로 찾습니다.
- 위 URL은 가장 최근에 낸 버전입니다. 새 버전으로 바꾸려면 같은 명령을 다시 실행합니다. 버전을 고정하려면 위 "설치"처럼 버전이 있는 URL을 씁니다.
- 서버는 `.wasm`을 `application/wasm`으로 보내야 합니다.

페이지의 `<head>`에 import map을 둡니다. 엔진을 가져오는 모듈 스크립트보다 앞에 있어야 합니다. 주소는 위에서 푼 폴더가 사이트에서 보이는 주소입니다.

```html
<script type="importmap">
  {
    "imports": {
      "@gzupark/matrix-engine-rust": "/vendor/matrix-engine-rust/matrix_wasm.js",
      "@gzupark/matrix-engine-rust/query": "/vendor/matrix-engine-rust/query/matrix_wasm.js",
      "@gzupark/matrix-engine-rust/data": "/vendor/matrix-engine-rust/data/index.js"
    }
  }
</script>
```

엔진을 쓰는 코드는 JS 파일(아래에서는 `static/matrix.js`)에 두고, 페이지에서 그 파일을 부릅니다.

```html
<div class="matrix" data-date="2026-01-01">
  <canvas style="width: 100%; height: 400px"></canvas>
</div>
<script type="module" src="/matrix.js"></script>
```

`static/matrix.js`는 `class="matrix"`인 요소마다 엔진을 만들어 그 안의 canvas에 붙입니다. 엔진은 붙어 있는 동안 스스로를 붙잡으므로 반복문 안의 지역 변수로 두어도 됩니다.

```js
import init, { createEngine, createMatrix } from '@gzupark/matrix-engine-rust';
import data from '@gzupark/matrix-engine-rust/data';

await init();
const matrix = createMatrix(data);
for (const root of document.querySelectorAll('.matrix')) {
  const engine = createEngine(matrix, { date: root.dataset.date });
  const attached = engine.attach(root.querySelector('canvas'), { theme: 'light', background: 'filled' });
  if (!attached.ok) {
    root.textContent = '이 브라우저에서는 3D 큐브를 보일 수 없습니다.';
    engine.free();
  }
}
```

- 브라우저가 WebGL2를 주지 않으면 `attach`가 `{ ok: false }`를 돌려줍니다. 위 예는 빈 canvas 대신 알림을 보입니다. 같은 자리에 표를 보이려면 위 "canvas에 붙이기"처럼 `engine.slice()`로 표를 그립니다.

- Markdown으로 글을 쓰는 정적 사이트 생성기에서는 엔진을 쓰는 코드를 글 안의 `<script>`에 직접 넣지 않습니다. Markdown 처리기는 HTML 블록을 빈 줄에서 끝내므로, 스크립트 안에 빈 줄이 있으면 그 뒤가 글로 바뀌어 문법 오류가 납니다.

### Zola

Zola 0.23.6에서 확인했습니다. Zola 0.23은 shortcode를 없애고 component를 씁니다.

1. 위 명령으로 묶음을 `static/vendor/matrix-engine-rust`에 풀고, 위 `matrix.js`를 `static/matrix.js`에 둡니다.
2. `templates/base.html`의 `<head>`에 import map을 둡니다. 주소는 `get_url`로 적어 `base_url`을 따르게 합니다.

   ```html
   <script type="importmap">
     {
       "imports": {
         "@gzupark/matrix-engine-rust": "{{ get_url(path='vendor/matrix-engine-rust/matrix_wasm.js') }}",
         "@gzupark/matrix-engine-rust/query": "{{ get_url(path='vendor/matrix-engine-rust/query/matrix_wasm.js') }}",
         "@gzupark/matrix-engine-rust/data": "{{ get_url(path='vendor/matrix-engine-rust/data/index.js') }}"
       }
     }
   </script>
   ```

3. `templates/components.html`에 component를 둡니다. 스크립트는 `src`로만 부르므로 Markdown에 깨지지 않습니다.

   ```html
   {% component matrix(date) %}
   <div class="matrix" data-date="{{ date }}">
   <canvas style="width: 100%; height: 400px"></canvas>
   </div>
   <script type="module" src="{{ get_url(path='matrix.js') }}"></script>
   {% endcomponent matrix %}
   ```

4. 글에서 component를 부릅니다.

   ```md
   {{ <matrix date="2026-01-01" /> }}
   ```

`zola serve`는 `.wasm`을 `application/wasm`으로 보냅니다. 배포할 호스팅에서는 따로 확인합니다.

## 공개 API

`.`과 `./query`가 함께 내보내는 것입니다. 인자와 결과의 타입은 패키지의 `.d.ts`에 있습니다.

| 이름 | 하는 일 |
|---|---|
| `init(options?)` | wasm을 띄움. 기본 내보내기. `Promise`를 돌려줌 |
| `initSync({ module })` | wasm의 바이트로 바로 띄움. 테스트와 worker용 |
| `createMatrix(data)` | 데이터를 합친 `Matrix` |
| `createView(matrix)` | 화면에 쓸 값을 만드는 `View` |
| `DataError`, `QueryError` | 오류 class |

`Matrix`입니다.

| 이름 | 하는 일 |
|---|---|
| `cell(query)` | 칸 하나의 규칙 항목 |
| `grid(query)` | 날짜 하나의 여러 칸을 한 번에 |
| `diff(query)` | 칸 하나가 두 날짜 사이에 어떻게 바뀌었는지 |
| `diffGrid(query)` | 여러 칸을 두 날짜 사이에 한 번에 비교 |
| `ruled(query)` | 그 항목의 규칙이 칸에 걸리는지 |
| `rule(id)` | 규칙 하나를 파일에 적힌 그대로 |
| `source(id)` | 출처 하나를 파일에 적힌 그대로 |
| `taxonomy` | 계좌, 상품, 항목, 구성요소의 목록 |
| `free()` | 풂 |

`View`입니다.

| 이름 | 하는 일 |
|---|---|
| `display(query)` | 칸 하나의 글과 각주 |
| `displayTable(query)` | 여러 칸의 글과, 표 하나로 매긴 각주 번호 |
| `slice(query)` | 단면 하나의 표 |
| `cube(query)` | 그릴 큐브의 모델. `.`에만 있음 |
| `situations` | 화면이 고르게 할 수 있는 상황의 목록 |
| `free()` | 풂 |

`.`에만 있는 것입니다.

| 이름 | 하는 일 |
|---|---|
| `createEngine(matrix, { date })` | 상태를 가진 `Engine` |
| `colors(theme?)` | 블록의 톤마다의 색과 그 테마에서 고른 칸의 테두리 색(`#rrggbb`). 범례를 큐브와 맞출 때 씀 |
| `engine.state` | 날짜, 계좌, 보기, 선택, 자동 회전, 정면 회전 잠금 |
| `engine.cube` | 지금 그리는 큐브의 모델 |
| `engine.subscribe(listener)` | 상태가 바뀔 때마다 알림. 멈추는 함수를 돌려줌 |
| `engine.subscribeHover(listener)` | 마우스가 멈춘 칸과 그 값을 알림. 멈추는 함수를 돌려줌 |
| `engine.setAccounts(ids)` | 큐브에 넣을 계좌 |
| `engine.setView(view)` | 큐브 전체, 단면, 정면 |
| `engine.back()` | 정면에서 단면으로, 단면에서 전체로 |
| `engine.select(cell)` | 칸 고르기. `null`이면 풂 |
| `engine.slice(options?)` | 보는 단면의 표 |
| `engine.setAutoRotate(on)` | 자동 회전 |
| `engine.setFrontLocked(on)` | 정면 보기의 회전 잠금 |
| `engine.attach(canvas, appearance?)` | canvas에 그리기 시작 |
| `engine.resetCamera()` | 시점을 처음으로 |
| `engine.dispose()` | 그리기를 뗌 |
| `engine.free()` | 엔진을 풂 |

## 확인한 환경

아래는 확인한 것만 적었습니다. 적지 않은 브라우저와 번들러는 확인하지 않았습니다.

| 환경 | 확인한 것 |
|---|---|
| Chrome 158 (macOS, arm64) | 번들러 없이 import map으로 이 문서의 예를 모두 실행함. canvas에 붙으면 `{ ok: true }`이고, `--disable-3d-apis`로 3D를 끄면 표로 넘어감 |
| Vite 8.4.0 | 플러그인 없이 빌드하면 진입점마다 wasm이 자산 하나로 나오고 JS가 그 이름을 가리킴. 표와 canvas의 예를 빌드한 결과가 Chrome 158에서 돎 |
| TypeScript 7.0.2 | `moduleResolution`이 `bundler`, `lib`이 `esnext`와 `dom`일 때 선언으로 타입 검사가 통과함 |
| Zola 0.23.6 | 위 "번들러 없이 쓰기"의 import map과 component로 글 안에 큐브와 표를 띄움. `zola serve`가 `.wasm`을 `application/wasm`으로 보냄 |
| Node 26.14.0 | 이 문서의 예를 실행함. 테스트에만 쓰고 받치는 환경은 아님 |

- Firefox와 Safari는 확인하지 않았습니다.
- 번들러 없이 쓰는 방법은 위 "번들러 없이 쓰기"에 있습니다.
- TypeScript에서는 `lib`에 `esnext`를 넣거나 `skipLibCheck`를 켭니다. 선언 파일이 `Symbol.dispose`를 씁니다.
- CommonJS(`require`)는 받치지 않습니다.

## 데이터의 출처와 라이선스

- 코드와 데이터 파일의 구성은 MIT 라이선스입니다. 패키지의 `LICENSE`에 있습니다.
- 데이터는 법령, 정부 자료, 증권사 안내에서 사실만 가져와 정리했습니다. 외부 자료에 대한 권리는 발행한 곳에 있습니다. 출처별 이용조건과 출처 표시는 패키지의 `THIRD_PARTY.md`에 있습니다.
- 규칙마다의 출처는 `matrix.source(id)`로 읽습니다. 규칙의 출처 ID는 `matrix.rule(id)`에 있습니다.
- 이 엔진의 결과는 정보의 정확성, 완전성, 최신성을 보장하지 않으며 투자 권유가 아닙니다. 실제 투자와 세무의 결정에는 공식 자료를 확인합니다.

공개 API를 TypeScript 엔진과 맞춘 방법, 패키지를 묶는 방법은 저장소의 `docs/architecture/RUST_ENGINE.md`와 `docs/architecture/RUST_PACKAGE.md`에 있습니다. https://github.com/GzuPark/finance-kr-n-dim-matrix
