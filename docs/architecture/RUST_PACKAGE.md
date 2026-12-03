# Rust 엔진의 패키지와 배포

이슈 [#115](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/115)의 결과물입니다. 다른 웹 프로젝트가 Rust 엔진을 패키지로 설치해 쓰는 방법을 정합니다. 패키지의 형태, 이름과 버전, 배포 위치, 데이터를 얻는 길, 릴리스, 고지, 크기입니다.

엔진 안의 crate와 JS API는 [RUST_ENGINE.md](RUST_ENGINE.md)가 정합니다. 이 문서는 그 결과를 어떻게 묶어 내보내는지만 정합니다. TypeScript 엔진의 배포는 이 문서의 범위 밖입니다.

아래의 "확인함"은 [확인한 환경과 명령](#확인한-환경과-명령)에 적은 환경에서 실제로 해 본 것입니다. 해 보지 않은 것은 그렇게 적었습니다.

## 결정

| 항목 | 결정 |
|---|---|
| 담기는 것 | wasm, JS glue, TypeScript 타입 선언, 데이터 모듈, `LICENSE`, `THIRD_PARTY.md`, `README.md` |
| 빌드 대상 | wasm-bindgen의 `web` 대상 하나. 번들러와 번들러 없는 `<script type="module">`을 함께 받침 |
| wasm을 띄우는 법 | 기본 내보내기 `init()`을 기다림. wasm은 JS glue 옆에서 `import.meta.url`로 찾음. 다른 곳에 두면 `init()`에 위치를 넘김 |
| 묶는 도구 | wasm-pack. `package.json`은 wasm-pack이 만든 것을 쓰지 않고 저장소의 것을 씀 |
| 이름 | `@gzupark/matrix-engine-rust` |
| 버전 | SemVer. 태그 `rust-v<버전>`과 `package.json`의 버전이 같음 |
| 조회만 쓰는 진입점 | 같은 패키지의 `./query`. `.`은 3D까지 있는 빌드 |
| 배포하는 때 | 저장소 주인이 지정할 때만. 그 전에는 저장소 안의 예제로 시험함 |
| 배포 위치 | GitHub Releases에 붙인 tarball을 URL로 설치 |
| 데이터 | 같은 패키지의 `./data`. 릴리스할 때 `data/`의 파일을 그대로 담음 |
| 데이터와 엔진의 짝 | 같은 패키지에 담겨 고정됨. 받치는 짝은 그것뿐이고, 다른 데이터를 넘기는 것은 받치지 않음 |
| 릴리스를 일으키는 것 | 저장소 주인이 `rust-v*` 태그를 push |
| `--weak-refs` | 따로 켜지 않음. 지금의 wasm-bindgen은 켜지 않아도 같은 코드를 만듦. 가비지 수집에 기대지 않고 `dispose()`를 부름. 붙어 있는 엔진은 가비지 수집이 풀지 않음(#252) |
| 크기 | 상한은 두지 않고 크기를 기록함. 배포 빌드는 `opt-level = "z"`, LTO, `codegen-units = 1`, wasm-opt |

## 패키지에 담기는 것

```text
package/
  package.json
  README.md
  LICENSE            저장소의 MIT
  THIRD_PARTY.md     docs/data/THIRD_PARTY.md
  matrix_wasm.js     3D까지 있는 빌드 (.)
  matrix_wasm.d.ts
  matrix_wasm_bg.wasm
  snippets/          오류 class (#204)
  query/             조회만 있는 빌드 (./query)
    matrix_wasm.js
    matrix_wasm.d.ts
    matrix_wasm_bg.wasm
    snippets/
  data/              데이터 모듈 (./data)
    index.js
    index.d.ts
```

파일 이름은 crate `matrix-wasm`에서 wasm-bindgen이 만드는 이름입니다. 쓰는 쪽은 파일 이름이 아니라 아래의 `exports`로만 가져옵니다.

```json
{
  "name": "@gzupark/matrix-engine-rust",
  "version": "0.1.0",
  "type": "module",
  "license": "MIT",
  "files": [
    "matrix_wasm.js", "matrix_wasm.d.ts", "matrix_wasm_bg.wasm",
    "snippets/", "query/", "data/", "README.md", "LICENSE", "THIRD_PARTY.md"
  ],
  "exports": {
    ".": { "types": "./matrix_wasm.d.ts", "default": "./matrix_wasm.js" },
    "./query": { "types": "./query/matrix_wasm.d.ts", "default": "./query/matrix_wasm.js" },
    "./data": { "types": "./data/index.d.ts", "default": "./data/index.js" },
    "./matrix_wasm_bg.wasm": "./matrix_wasm_bg.wasm",
    "./query/matrix_wasm_bg.wasm": "./query/matrix_wasm_bg.wasm"
  },
  "sideEffects": false
}
```

- wasm 파일을 `exports`에 두는 것은 Node에서 바이트를 읽어 `initSync`에 넘기는 쪽을 위해서입니다. #116의 JS 테스트가 이 길을 씁니다.
- `files`로 담을 파일을 정합니다. `files`가 없으면 npm은 폴더의 파일을 모두 담으므로 wasm-pack이 만든 `.gitignore`와 `package.json`이 섞입니다. 무엇이 담겼는지는 #122가 묶음의 파일 목록으로 검사합니다.
- `snippets/`는 wasm-bindgen이 crate의 `js/errors.js`를 옮겨 둔 곳입니다. 폴더 이름에 crate의 해시가 들어갑니다. 빌드 스크립트가 진입점의 끝에 그 안의 `DataError`, `QueryError`를 다시 내보내는 줄을 붙입니다(RUST_ENGINE.md "오류").
- `version`은 릴리스 워크플로가 태그와 비교하는 값입니다. 버전을 올리는 것은 이 값을 바꾸는 커밋입니다.
- 빌드 결과물은 저장소에 넣지 않습니다. 릴리스할 때 만듭니다.

### 조회만 쓰는 진입점

[RUST_ENGINE.md](RUST_ENGINE.md)의 "조회만 쓰는 빌드"는 feature `cube`를 끈 빌드입니다. 두 빌드를 한 패키지의 두 진입점으로 담습니다.

- 번들러는 가져온 진입점의 wasm만 결과물에 넣습니다. 진입점 둘에 크기가 다른 wasm을 둔 시험 패키지에서 `./query`만 가져와 Vite로 빌드하니 `./query`의 wasm 하나만 나왔습니다. 번들러 없이 쓰면 브라우저는 가져온 파일만 받습니다. 그래서 표만 보이는 쪽은 `./query`를 가져오면 렌더러를 받지 않습니다.
- 패키지를 둘로 나누면 버전과 릴리스가 둘이 되고, 둘의 짝을 쓰는 쪽이 맞춰야 합니다. 한 패키지면 짝이 고정됩니다. 늘어나는 것은 설치할 때의 묶음 크기뿐입니다.
- `cube` feature는 #117에서 생겼습니다. #116에서는 빌드가 하나라 `.`과 `./query`가 같은 빌드를 가리켰고, #117부터 `.`이 엔진까지 있는 빌드입니다. 렌더러는 그 뒤의 이슈에서 `.`에 더해집니다.

## 쓰는 방법

받치는 쓰는 방법은 셋입니다. 모두 `web` 대상의 같은 파일을 씁니다.

| 쓰는 방법 | 받침 | 확인 |
|---|---|---|
| ESM 번들러(Vite 등) | `new URL(..., import.meta.url)`을 자산으로 다루는 번들러 | 확인함. Vite 6이 wasm을 해시가 붙은 자산으로 내보내고 주소를 고쳐 씀. 플러그인 없음 |
| 번들러 없는 `<script type="module">` | import map이나 상대 경로로 JS glue를 가져옴 | 확인함. Chrome에서 import map으로 불러 저장소의 데이터 전체를 합침 |
| Node | `initSync`에 wasm 바이트를 넘김. 테스트용 | 확인함. Node 26에서 바이트를 읽어 저장소의 데이터 전체를 합침 |

받치지 않는 것입니다.

- **wasm-bindgen의 `bundler` 대상.** wasm을 ESM으로 가져오므로 번들러에 따로 플러그인이 있어야 합니다. Vite 6은 플러그인 없이 `vite:wasm-fallback`에서 빌드가 실패했습니다.
- **CommonJS(`require`)와 `nodejs` 대상.** 엔진은 브라우저가 대상입니다. Node는 테스트에서만 씁니다.

### 번들러로 쓰기

```js
import init, { createMatrix } from '@gzupark/matrix-engine-rust/query';
import data from '@gzupark/matrix-engine-rust/data';

await init();
const matrix = createMatrix(data);
```

`createMatrix`와 그 인자의 모양은 [RUST_ENGINE.md](RUST_ENGINE.md)의 "wasm 패키지"에 있습니다.

### 번들러 없이 쓰기

```html
<script type="importmap">
{ "imports": {
  "@gzupark/matrix-engine-rust/query": "./node_modules/@gzupark/matrix-engine-rust/query/matrix_wasm.js",
  "@gzupark/matrix-engine-rust/data": "./node_modules/@gzupark/matrix-engine-rust/data/index.js"
} }
</script>
<script type="module">
  import init from '@gzupark/matrix-engine-rust/query';
  await init();
</script>
```

- 서버는 `.wasm`을 `application/wasm`으로 보내야 합니다. `WebAssembly.instantiateStreaming`이 이 형식을 요구합니다. 다른 형식이면 wasm-bindgen의 glue가 경고를 남기고 `WebAssembly.instantiate`로 다시 시도합니다. 이 길은 glue의 코드에서 읽었고 실행해 보지는 않았습니다.
- 경로는 쓰는 쪽이 패키지를 어디에 두었는지에 따릅니다.

### TypeScript

- `types` 조건으로 선언 파일을 찾습니다. `moduleResolution`은 `bundler`나 `node16` 이상이어야 `exports`를 읽습니다.
- wasm-bindgen이 만든 선언에 `[Symbol.dispose]()`가 있습니다. `skipLibCheck`를 켜지 않고 `lib`에 `esnext`(또는 `esnext.disposable`)가 없으면 선언 파일에서 오류가 납니다. TypeScript 5.9에서 `lib`을 `es2022`로 두면 오류가 났고, `esnext`로 두면 없어졌습니다. `skipLibCheck`를 켠 프로젝트에서는 나지 않습니다. 이 요구는 패키지의 README에 적습니다.

## wasm을 띄우는 방법

- 기본 내보내기 `init()`은 `Promise`를 돌려줍니다. 끝나기 전에 다른 내보내기를 부르면 안 됩니다. [RUST_ENGINE.md](RUST_ENGINE.md)의 "만들고 없애기"와 같습니다.
- 인자 없이 부르면 JS glue와 같은 폴더의 wasm을 `new URL('matrix_wasm_bg.wasm', import.meta.url)`로 찾습니다. 번들러는 이 식을 자산으로 바꿉니다.
- wasm을 CDN 같은 다른 곳에 두면 `init({ module_or_path: url })`로 위치를 넘깁니다. 바이트나 `WebAssembly.Module`을 넘길 수도 있습니다.
- `initSync({ module: bytes })`는 이미 바이트가 있는 쪽을 위한 것입니다. 브라우저의 메인 스레드는 큰 wasm을 동기로 컴파일하지 못하게 할 수 있으므로 테스트와 worker에서만 씁니다.

## 묶는 도구

wasm-pack으로 빌드합니다.

- wasm-pack은 crate가 쓰는 wasm-bindgen과 같은 버전의 CLI를 받아 쓰고, wasm-opt를 돌립니다. 두 버전을 손으로 맞추지 않아도 됩니다.
- wasm-pack이 만드는 `package.json`은 쓰지 않습니다. 진입점 둘, 데이터, 고지를 담는 `package.json`은 저장소에 두고, 빌드한 파일을 그 옆에 모아 묶음을 만듭니다. 모으는 명령은 `engines/rust/scripts/build-package.mjs`이고, 저장소의 `package.json`과 `README.md`는 `engines/rust/package/`에 있습니다.
- 확인한 wasm-pack은 0.15.1이고, 이때 wasm-bindgen은 0.2.130이었습니다.

### `--weak-refs`

따로 켜지 않습니다. wasm-bindgen 0.2.130은 `--weak-refs`를 켜지 않아도 내보낸 클래스마다 `FinalizationRegistry`를 씁니다. 켠 빌드와 켜지 않은 빌드의 JS glue가 같았습니다. 닿을 수 없게 된 객체를 가비지 수집이 풀 수도 있지만 보장되지 않습니다. 명세가 콜백을 부른다고 보장하지 않고, 듣는 쪽이 엔진을 붙잡으면 닿을 수 있는 채로 남습니다. 쓰는 쪽은 다 쓴 엔진에 늘 `dispose()`를 부릅니다([RUST_ENGINE.md](RUST_ENGINE.md) "만들고 없애기"). README에도 이렇게 적습니다.

반대로 가비지 수집이 쓰는 중인 엔진을 푸는 일은 막습니다(#252). 쓰는 쪽이 붙어 있는 엔진의 참조를 놓치면 엔진이 풀려 그리기가 오류 없이 멈췄습니다. 이제 페이지에 있는 canvas에 붙은 엔진은 `dispose()`나 `free()` 전까지 스스로를 붙잡습니다([RUST_ENGINE.md](RUST_ENGINE.md) "만들고 없애기").

## 이름과 버전

- 이름은 `@gzupark/matrix-engine-rust`입니다. scope 뒤의 이름은 [REPOSITORY.md](REPOSITORY.md)가 정한 TypeScript 엔진의 패키지 이름처럼 `matrix-engine-` 다음에 언어를 적었습니다. TypeScript 엔진의 이름 `matrix-engine-typescript`에는 scope가 없습니다. 그 이름은 배포하지 않는 workspace 패키지의 이름이고, TypeScript 엔진을 배포할 때의 이름은 이 문서의 범위 밖입니다.
- scope는 저장소 주인의 이름을 소문자로 쓴 것입니다. GitHub Packages는 scope가 주인의 이름이어야 합니다. 나중에 배포 위치를 그쪽으로 옮겨도 이름을 바꾸지 않아도 됩니다.
- 버전은 SemVer이고 `0.1.0`에서 시작합니다. `1.0.0` 전에는 부 버전이 바뀌면 API가 바뀔 수 있습니다.
- 태그는 `rust-v<버전>`입니다. 저장소에 TypeScript 엔진도 있으므로 태그에 엔진을 적습니다. 릴리스 워크플로가 태그의 버전과 `package.json`의 버전이 같은지 확인합니다.

## 배포 위치

GitHub Releases에 tarball을 붙이고, 쓰는 쪽은 그 URL로 설치합니다. 첫 릴리스는 `rust-v0.1.0`입니다(#123). 언제 릴리스하는지는 아래 "배포하는 때"를 따릅니다.

```sh
npm install https://github.com/GzuPark/finance-kr-n-dim-matrix/releases/download/rust-v0.1.0/gzupark-matrix-engine-rust-0.1.0.tgz
pnpm add https://github.com/GzuPark/finance-kr-n-dim-matrix/releases/download/rust-v0.1.0/gzupark-matrix-engine-rust-0.1.0.tgz
```

- **인증.** 저장소가 공개이므로 필요 없습니다.
- **버전 고정.** URL에 버전이 있습니다. npm과 pnpm 모두 lockfile에 URL과 `sha512` 무결성 값을 적었습니다. 같은 URL의 파일을 바꿔 두고 빈 캐시로 lockfile대로 설치하니 npm은 `EINTEGRITY`, pnpm은 무결성 검사 실패로 멈췄습니다. 캐시에 앞의 파일이 있으면 둘 다 받지 않고 캐시의 파일을 썼습니다. 그래서 한 번 낸 묶음은 바꾸지 않고, 고칠 것이 있으면 버전을 올려 다시 냅니다.
- **실제 URL로 확인한 것.** #123에서 첫 릴리스 `rust-v0.1.0`의 URL로, 저장소 밖의 빈 프로젝트 두 곳에 위 두 명령으로 설치했습니다. 환경은 macOS 27.2.1(arm64), Node 26.14.0, npm 11.21.3, pnpm 12.23.0입니다. 둘 다 GitHub가 보내는 다른 호스트로의 302를 따라가 설치했고, lockfile에 URL과 `sha512` 무결성 값을 적었습니다. 설치한 패키지의 `./query`와 `./data`로 칸 하나를 조회하니 `resolved`가 나왔습니다. #115에서는 같은 모양을 로컬 서버로만 확인했습니다.
- 버전을 올리려면 쓰는 쪽이 URL을 바꿉니다.

### 후보마다 해 본 것

| 후보 | 설치 명령 | 인증 | 버전 고정 | 결과 |
|---|---|---|---|---|
| GitHub Releases의 tarball | `npm install <URL>` | 없음 | URL과 lockfile의 무결성 값 | 고름. 로컬 서버로 npm, pnpm 설치와 302를 확인함 |
| GitHub Packages의 npm registry | `.npmrc`에 `@gzupark:registry=https://npm.pkg.github.com`과 토큰을 적고 `npm install @gzupark/matrix-engine-rust@0.1.0` | 읽을 때도 토큰이 필요함 | registry의 버전 | 고르지 않음. 토큰 없이 GitHub의 공개 패키지(`@github/copilot-language-server`)를 읽으니 401이었음. 쓰는 쪽마다 토큰을 만들어야 함. 올려 보지는 않음 |
| 빌드 결과를 담은 브랜치나 태그를 git URL로 | `npm install github:GzuPark/finance-kr-n-dim-matrix#<태그>` | 없음 | 태그 | 고르지 않음. 로컬 git 저장소의 태그로 npm, pnpm 설치를 확인함. 패키지는 빌드해야 나오는 파일이므로 빌드 결과를 어느 브랜치나 태그에 넣어야 하고, 빌드 결과물을 저장소에 넣지 않는 규칙과 맞지 않음. npm은 저장소의 맨 위에 있는 패키지만 설치하는 것도 걸림 |
| npm 공개 registry | `npm install @gzupark/matrix-engine-rust` | 없음 | registry의 버전 | 해 보지 않음. npm 계정과 `gzupark` 조직이 있어야 하고, GitHub 저장소에서 배포한다는 출발점 밖임. 이름을 바꾸지 않고 나중에 더할 수 있음 |

## 데이터

엔진은 파일을 읽지 않고 쓰는 쪽이 읽은 데이터를 넘겨받습니다([REPOSITORY.md](REPOSITORY.md)). 쓰는 쪽이 데이터를 얻는 길은 같은 패키지의 `./data`입니다.

```js
import data from '@gzupark/matrix-engine-rust/data';
// data.taxonomy, data.sources: 파일을 JSON.parse한 값
// data.rules: 파일 이름을 키로 하고 그 파일을 JSON.parse한 값을 값으로 하는 객체
```

- 릴리스할 때 `data/`의 파일을 읽은 값 그대로 JS 모듈 하나에 담습니다. 값을 바꾸거나 합치지 않습니다. #204 전에는 파일의 글자를 담았습니다.
- 모양은 엔진이 받는 데이터와 같습니다(RUST_ENGINE.md "받는 데이터"). 쓰는 쪽이 파일 목록을 알거나 파일을 하나씩 가져오지 않아도 됩니다.
- 데이터를 JSON 파일이 아니라 JS 모듈로 내므로 번들러에 따로 설정이 필요 없습니다. Vite에서 확인했습니다. 번들러 없이도 import map으로 가져옵니다.
- 조회만 쓰는 쪽도 데이터는 같습니다. 데이터를 쓰지 않는 쪽은 `./data`를 가져오지 않으면 받지 않습니다.

### 엔진 버전과 데이터의 짝

- 같은 패키지에 담기므로 엔진과 데이터의 짝은 버전 하나로 고정됩니다. 쓰는 쪽이 따로 맞출 것이 없습니다.
- 받치는 짝은 같은 패키지의 엔진과 데이터뿐입니다. 쓰는 쪽이 다른 데이터(예: 저장소 `main`의 더 새 데이터)를 넘기는 것은 받치지 않습니다.
- 엔진은 `schema_version`이 1이 아닌 파일을 `DataError`로 거절합니다(`matrix-query`에 이미 있음). 이 검사는 파일 형식이 크게 바뀐 것만 잡습니다. `schema_version`이 그대로 1인 새 데이터가 이 엔진이 모르는 필드나 값을 담으면, 형식 오류로 거절되거나 오류 없이 그 필드를 빼고 읽혀 결과가 달라질 수 있습니다. 그래서 다른 데이터를 넘겨도 엔진이 맞는지를 확인해 준다고 보지 않습니다.
- 더 새 데이터가 필요하면 그 데이터를 담은 새 버전을 릴리스합니다.
- 데이터만 바뀌어도 패치 버전을 올려 다시 릴리스합니다.

검토한 다른 길입니다.

- **데이터 패키지를 따로 냄.** 짝을 맞추는 일이 쓰는 쪽으로 가고, 릴리스가 둘이 됩니다.
- **쓰는 쪽이 저장소에서 가져감.** `main`의 데이터는 언제든 바뀌고 엔진 버전과 짝이 없습니다. 태그의 파일을 가져가면 짝은 맞지만 파일 목록을 쓰는 쪽이 알아야 합니다.

## 배포하는 때

- 배포는 저장소 주인이 지정할 때만 합니다. 이슈를 끝내거나 PR을 머지했다고 배포하지 않습니다.
- 배포하기 전에는 저장소 안의 예제(`examples/rust`)가 엔진을 씁니다. 사용자는 예제를 띄워 엔진을 시험합니다. 예제는 저장소에서 빌드한 패키지를 가져오고 릴리스의 묶음을 거치지 않습니다. 예제는 `engines/rust/target/package`를 pnpm의 `link:`로 의존해 패키지의 이름으로 가져옵니다(#56, [REPOSITORY.md](REPOSITORY.md) "pnpm과 Cargo의 범위").
- 묶음이 저장소 밖에서 설치되는지는 #122가 배포 없이 로컬에서 만든 묶음으로 확인합니다.
- 릴리스 워크플로(#123)는 태그가 push될 때만 돕니다. PR, `main`으로의 push, 정해진 시각에는 돌지 않습니다.

## 릴리스

- 저장소 주인이 `rust-v<버전>` 태그를 push하면 GitHub Actions가 릴리스합니다. 워크플로는 `.github/workflows/release.yml`입니다(#123).
- 워크플로가 하는 일은 차례로 태그와 `package.json`의 버전 비교, 같은 태그의 GitHub Release가 이미 있는지 확인, `pnpm test`, 묶음 만들기, GitHub Release를 만들고 묶음을 붙이기입니다. `pnpm test`가 배포 빌드로 `engines/rust/target/package`를 만들고 그 묶음을 저장소 밖에서 설치해 보므로(#122), 워크플로는 따로 빌드하지 않고 그 폴더를 묶습니다.
- GitHub에 맡기지 않는 두 단계는 `engines/rust/scripts/release.mjs`에 있고, `engines/rust/test/release.test.mjs`가 `pnpm test`에서 확인합니다. `version <태그>`는 태그가 `rust-v<버전>` 모양이 아니거나 버전이 `package.json`과 다르면 두 값을 적고 실패합니다. `pack <폴더>`는 그 폴더에 묶음과 릴리스 기록(`notes.md`)을 만들고 묶음의 경로를 출력합니다. 기록에는 묶음의 크기와 푼 크기를 바이트로 적습니다.
- 권한은 워크플로 전체가 `contents: read`이고, 릴리스를 만드는 job만 `contents: write`입니다. 토큰은 Actions가 주는 `github.token`만 쓰고 저장소에 비밀 값을 두지 않습니다.
- 릴리스하는 순서입니다. 버전을 올리는 커밋(`engines/rust/package/package.json`의 `version`)을 `main`에 넣고, 그 커밋에 태그를 달아 push합니다.

```sh
git tag rust-v<버전> <커밋>
git push origin rust-v<버전>
```
- 릴리스마다 같은 묶음을 버전이 없는 이름 `gzupark-matrix-engine-rust.tgz`로도 붙입니다(#250). GitHub는 `releases/latest/download/<이름>`을 가장 최근 릴리스의 그 파일로 보내므로, `https://github.com/GzuPark/finance-kr-n-dim-matrix/releases/latest/download/gzupark-matrix-engine-rust.tgz`가 언제나 최신 버전의 묶음입니다. 저장소의 `README.md`와 패키지의 `README.md`는 이 URL의 설치 명령을 적고, 버전이 올라도 고치지 않습니다. `tests/readme.test.mjs`와 `release.test.mjs`가 두 문서의 URL과 붙이는 파일의 이름이 맞는지 `pnpm test`에서 확인합니다.
- 태그를 옮기거나 낸 묶음을 바꾸지 않으므로 위의 규칙과 불변 릴리스에 어긋나지 않습니다. 릴리스마다 제 파일이 따로 있고, 바뀌는 것은 GitHub가 `latest`를 어느 릴리스로 보내는지뿐입니다.
- 이 URL로 설치한 쪽의 lockfile은 이 URL과 그때 받은 묶음의 무결성 값을 적습니다. 새 버전이 나온 뒤에 캐시가 빈 곳에서 lockfile대로 설치하면 무결성 검사에서 멈춘다고 봅니다. "배포 위치"에서 같은 URL의 파일을 바꿔 확인한 것과 같은 경우이고, 이 URL로 직접 해 보지는 않았습니다. 버전을 고정해야 하는 쪽은 버전이 있는 URL을 씁니다.
- `rust-v0.1.0`에는 버전 없는 이름의 파일이 없고, 불변이라 더할 수 없습니다. 이 URL은 그다음 릴리스부터 됩니다.
- 같은 태그의 Release가 이미 있으면 워크플로는 실패하고 아무것도 바꾸지 않습니다. 한 번 낸 묶음을 덮어쓰면 lockfile의 무결성 값과 달라져, 캐시가 빈 쪽은 설치가 실패하고 캐시가 있는 쪽은 앞의 묶음을 계속 씁니다. 고칠 것이 있으면 버전을 올립니다. 태그를 지우고 다시 push하지 않습니다.
- 저장소 설정에서 GitHub의 불변 릴리스(immutable releases)를 켰습니다(#123, 2026-12-03). 낸 Release의 묶음과 태그를 바꾸지 않는다는 위의 규칙을 약속이 아니라 GitHub가 지키게 하려는 것입니다. 켜지 않으면 쓰기 권한이 있는 사람이나 토큰이 묶음을 바꾸거나 태그를 옮길 수 있고, 그러면 쓰는 쪽의 설치가 무결성 검사에서 실패하거나 사람마다 다른 묶음을 씁니다. 켜서 잃는 것은 잘못 낸 묶음을 고칠 수 없다는 것이고, 그때는 버전을 올려 다시 냅니다. 상태는 `gh api repos/GzuPark/finance-kr-n-dim-matrix/immutable-releases`로 봅니다.
- 묶음은 `npm pack`으로 만듭니다. 파일 이름은 `gzupark-matrix-engine-rust-<버전>.tgz`입니다.
- 저장소 밖에서 그 묶음이 설치되고 불리는지는 #122가 `pnpm test`에서 확인합니다.

## 설치해 쓰는 검사

이슈 [#122](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/122)에서 만들었습니다. `engines/rust/test/package.test.mjs`가 `pnpm test`에서 돕니다.

- `npm pack`으로 `target/package`를 릴리스와 같은 tarball로 묶고, 저장소의 workspace 밖인 임시 폴더에 `engines/rust/test/consumer/`를 복사한 프로젝트를 만들어 그 tarball을 `npm install --offline`으로 설치합니다. 임시 폴더는 테스트가 끝나면 지웁니다. 저장소에 둔 것은 그 프로젝트의 틀인 파일 일곱뿐입니다.
- 묶음의 파일 목록이 위 "패키지에 담기는 것"과 정확히 같은지 봅니다. 빠진 파일도, 더 담긴 파일도 실패입니다.
- 설치한 패키지의 두 진입점을 띄웁니다. `./query`로 칸 조회 하나를 부르고, `.`으로 `Engine`을 만듭니다. 진입점마다 인자 없는 `init()`을 부릅니다. `consumer/browser.mjs`가 먼저 돌아 `fetch`가 파일을 읽게 하므로, 브라우저가 번들러 없이 쓸 때처럼 wasm을 JS glue 옆에서 `import.meta.url`로 찾는지 봅니다.
- 설치한 패키지의 `README.md`에서 `js` 코드 블록을 모두 꺼내 블록마다 파일 하나로 실행합니다(#140). 문서의 예와 검사가 부르는 것이 같게 하려는 것입니다. `browser.mjs`는 `document.querySelector`가 WebGL2가 없는 canvas를 돌려주게도 하므로, canvas의 예는 표로 넘어가는 길을 돕니다. 실제 브라우저와 import map으로 띄우는 것은 이 검사에 없습니다. #140에서 Chrome 158로 따로 확인했습니다.
- 두 진입점을 가져오는 프로젝트를 Vite로 빌드해, 진입점마다 wasm이 자산 하나로 나오고 JS가 그 이름을 가리키는지 봅니다.
- 설치한 프로젝트의 `check.ts`를 `tsc`로 검사합니다. `moduleResolution`은 `bundler`, `lib`은 `esnext`와 `dom`입니다.
- 묶음의 크기(`npm pack`의 `size`와 `unpackedSize`)를 테스트 출력에 남깁니다. 아래 "크기"의 기록입니다.
- `vite`와 `typescript`는 이 검사를 위해 루트의 devDependencies에 둡니다. TypeScript 엔진의 것을 빌려 쓰지 않는 것은 두 엔진이 도구를 공유하지 않기 때문입니다([REPOSITORY.md](REPOSITORY.md)).
- 네트워크 없이 돕니다. `npm pack`, 의존이 없는 로컬 tarball의 `npm install --offline`, Vite 빌드, `tsc` 모두 내려받는 것이 없음을 확인했습니다. 루트의 `pnpm install`은 처음 한 번 네트워크가 필요합니다.
- 묶음에서 `matrix_wasm_bg.wasm`이나 `query/matrix_wasm_bg.wasm`을 빼면 어느 쪽이든 파일 목록, 두 진입점 띄우기, README의 예 실행, 번들러 빌드의 네 검사가 실패하고, `check.ts`에 틀린 타입을 넣으면 타입 검사가 실패하며 그 진단이 테스트 출력에 나오는 것을 확인했습니다.

## 고지

- 저장소의 `LICENSE`(MIT)를 담습니다.
- 데이터를 함께 담으므로 `docs/data/THIRD_PARTY.md`를 `THIRD_PARTY.md`로 담습니다. 이 문서는 데이터가 가져온 외부 자료의 이용조건과, 이 프로젝트의 라이선스가 외부 자료의 권리에 닿지 않는다는 것을 적습니다. 패키지로 받은 쪽도 같은 내용을 읽어야 합니다.
- `README.md`는 패키지를 처음 쓰는 사람이 이 문서 없이 설치해 표와 큐브를 띄우게 합니다. 설치, 진입점, 조회, 표, canvas에 붙이기와 3D를 쓸 수 없을 때의 표, 없애기, 오류, 공개 API, 확인한 환경, 데이터의 출처와 라이선스를 적습니다(#140). `engines/rust/package/README.md`에 있습니다.

## 크기

- 상한은 두지 않습니다. 3D까지 있는 빌드의 크기는 렌더러가 정해지는(#124) 전에는 잴 수 없습니다. #122가 묶음의 크기를 테스트 출력에 남기고, 릴리스 워크플로가 릴리스 기록에 남깁니다. 렌더러가 정해진 뒤에 상한을 다시 봅니다.
- 배포 빌드의 설정입니다. `[profile.release]`에 `opt-level = "z"`, `lto = true`, `codegen-units = 1`을 두고, wasm-pack이 wasm-opt를 돌립니다.
- 조회만 있는 시험 빌드(`matrix-query`로 데이터를 합치는 함수 하나)에서 잰 크기입니다.

| 설정 | wasm | gzip -9 |
|---|---|---|
| `opt-level = 3`, LTO, wasm-opt | 233,493바이트 | 93,189바이트 |
| `opt-level = "z"`, LTO, wasm-opt | 144,340바이트 | 59,371바이트 |

- 빌드 하나와 데이터, 고지를 담은 시험 묶음은 89,433바이트였습니다. 진입점 둘에 wasm 둘을 담은 시험 묶음은 185,055바이트였습니다. 둘째 묶음의 `.` 자리에는 `opt-level = 3` 빌드를 넣었으므로 실제 3D 빌드의 크기는 아닙니다.
- `opt-level = "z"`는 크기를 줄이는 대신 계산이 느려질 수 있습니다. 렌더러가 들어온 뒤 화면이 느리면 그때 다시 봅니다.

## 확인한 환경과 명령

이슈 #115에서 저장소 밖의 임시 폴더에 시험 crate와 쓰는 쪽 프로젝트를 만들어 확인했습니다. 실제 릴리스나 패키지 업로드는 하지 않았습니다.

| 도구 | 버전 |
|---|---|
| macOS (Apple silicon) | `aarch64-apple-darwin` |
| Rust | 1.100.1, 대상 `wasm32-unknown-unknown` |
| wasm-pack | 0.15.1 |
| wasm-bindgen | 0.2.130 |
| Node | 26.14.0 |
| npm | 11.21.3 |
| pnpm | 12.23.0 |
| Vite | 6.4.6 |
| TypeScript | 5.9.3 |
| Chrome | 158.0.8127.88 |

1. 시험 crate를 만들었습니다. `matrix-query`에 의존하고, taxonomy, sources, 규칙 파일 전체를 합쳐 계좌 수를 돌려주는 함수를 내보냅니다. `--weak-refs`를 비교할 때는 클래스 하나도 내보냈습니다.
2. `wasm-pack build --release --target web`과 `--target bundler`로 빌드했습니다. `--weak-refs`를 켠 빌드와 켜지 않은 빌드의 JS glue를 비교했습니다.
3. 위 "패키지에 담기는 것"의 모양으로 `package.json`을 쓰고, 저장소의 `data/`로 데이터 모듈을 만들어 `npm pack`으로 묶었습니다.
4. workspace 밖의 빈 프로젝트에 설치하고, Node에서 `initSync`로 띄워 데이터를 합쳤습니다. 설치 방법을 견줄 때는 규칙 파일 하나만 합쳤고, 데이터 모듈의 모양을 고친 뒤 규칙 파일 전체로 다시 합쳤습니다.
   - `npm install ./gzupark-matrix-engine-rust-0.0.0-probe.1.tgz`
   - `python3 -m http.server`로 묶음을 내놓고 `npm install http://127.0.0.1:8765/...tgz`, `pnpm add http://127.0.0.1:8765/...tgz`
   - 302로 다른 주소를 가리키는 서버를 두고 `npm install http://127.0.0.1:8766/releases/download/rust-v0.0.0/...tgz`
   - 묶음을 푼 파일만 담은 로컬 git 저장소에 태그를 달고 `npm install git+file://<경로>#<태그>`, `pnpm add git+file://<경로>#<태그>`
5. `npm view @github/copilot-language-server version`을 `@github:registry=https://npm.pkg.github.com`으로, 토큰 없이 불렀습니다. `401 Unauthorized`였습니다.
6. Vite 6 프로젝트에 설치하고 `vite build`를 했습니다. wasm이 `dist/assets`에 해시가 붙은 이름으로 나오고, JS가 그 주소를 가리켰습니다. `bundler` 대상의 빌드는 같은 Vite에서 `vite:wasm-fallback`으로 실패했습니다.
7. `vite build`의 결과와, import map으로 패키지를 가져오는 HTML을 각각 `python3 -m http.server`로 내놓고 Chrome에서 열었습니다. 두 쪽 모두 wasm을 띄워 데이터 모듈의 규칙 파일 전체를 합친 결과를 화면에 보였습니다. 이때 쓰는 쪽은 `./query`만 가져왔고, Vite의 결과에는 `./query`의 wasm 하나만 있었습니다. 서버는 `.wasm`을 `application/wasm`으로 보냈습니다.
8. 묶음의 내용을 바꿔 같은 URL에 두고, 빈 캐시(`npm ci --cache <빈 폴더>`, `pnpm install --frozen-lockfile --store-dir <빈 폴더>`)로 lockfile대로 설치했습니다. 둘 다 무결성 검사로 실패했습니다.
9. `tsc --noEmit --strict --moduleResolution bundler`로 패키지의 타입을 검사했습니다. 일부러 틀리게 쓴 줄만 오류가 났습니다. `lib`이 `es2022`일 때는 선언 파일의 `Symbol.dispose`도 오류가 났습니다.

## 지금 정하지 않은 것

- **크기의 상한.** 렌더러가 정해진(#124) 뒤에 정합니다.
- **npm 공개 registry에도 낼지.** 쓰는 쪽이 생기고 URL로 설치하는 것이 불편하다는 말이 나오면 정합니다. 이름은 그대로 쓸 수 있습니다.
- **데이터와 엔진이 맞는지 알리는 표시.** 패키지 밖의 데이터를 받치게 되면, 데이터에 그 데이터를 읽을 수 있는 엔진 버전을 적는 것 같은 표시를 정합니다. 지금은 같은 패키지의 짝만 받치므로 두지 않습니다.
- **CDN으로 바로 쓰는 길.** jsDelivr 같은 CDN은 npm registry나 GitHub 저장소의 파일을 내놓습니다. Releases의 묶음은 내놓지 않으므로 지금 고른 배포 위치로는 받치지 않습니다.
