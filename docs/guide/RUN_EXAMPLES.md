# 두 예제 실행하기

이슈 [#57](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/57)의 결과물입니다. 새로 받은 저장소에서 TypeScript 예제(`examples/typescript`)와 Rust 예제(`examples/rust`)를 브라우저에 띄우는 방법입니다. 두 예제는 같은 화면이고, 쓰는 엔진만 다릅니다.

## 필요한 도구

| 도구 | 버전 | 쓰는 곳 |
|---|---|---|
| Git | 아무 버전 | 저장소 받기 |
| Node | 26 | 두 예제. CI가 쓰는 버전 |
| pnpm | 루트 `package.json`의 `packageManager`에 적힌 버전 | 두 예제 |
| rustup | 1.28 이상 | Rust 예제만. Rust의 버전은 `engines/rust/rust-toolchain.toml`이 정함 |
| 브라우저 | WebGL2를 쓰는 브라우저 | 3D 큐브. 없으면 표만 보임(아래 "3D를 쓸 수 없을 때") |

처음 설치하고 처음 Rust 패키지를 빌드할 때 네트워크가 필요합니다. `pnpm install`은 npm 패키지를 받고, 첫 Rust 빌드는 wasm-pack이 쓰는 wasm-bindgen과 wasm-opt를 GitHub에서 받습니다.

## 받고 설치하기

```sh
git clone https://github.com/GzuPark/finance-kr-n-dim-matrix.git
cd finance-kr-n-dim-matrix
pnpm install --frozen-lockfile
```

이 문서의 명령은 모두 저장소 루트에서 실행합니다. 따로 적은 곳만 예외입니다.

## TypeScript 예제 띄우기

```sh
pnpm --filter example-typescript dev
```

Vite가 출력하는 주소(보통 `http://localhost:5173/`)를 브라우저로 엽니다. 엔진의 소스를 예제와 함께 묶으므로 엔진을 따로 빌드하지 않습니다.

## Rust 예제 띄우기

1. Rust의 버전을 설치합니다. `engines/rust`에서 실행해야 `rust-toolchain.toml`의 버전과 wasm 대상이 설치됩니다. 이름 없이 부르는 `rustup toolchain install`이 이 파일을 읽는 것은 rustup 1.28부터입니다. `rustup --version`으로 확인하고, 낮으면 `rustup self update`로 올립니다.

   ```sh
   (cd engines/rust && rustup toolchain install)
   ```

2. Rust 엔진의 패키지를 빌드합니다. 결과는 `engines/rust/target/package`이고, 예제가 이 폴더를 패키지로 가져옵니다.

   ```sh
   pnpm run build:rust
   ```

3. 예제를 띄웁니다.

   ```sh
   pnpm --filter example-rust dev
   ```

Vite가 출력하는 주소를 브라우저로 엽니다. TypeScript 예제를 띄워 둔 채라면 Vite가 다음 포트(보통 `5174`)를 씁니다.

`git pull` 등으로 Rust 엔진이나 `data/`가 바뀐 뒤에는 2번을 다시 합니다. 패키지는 빌드할 때의 데이터를 담으므로, 데이터만 바뀌어도 다시 빌드해야 Rust 예제가 새 값을 보입니다. 패키지가 없거나 Rust 소스, `data/`, `LICENSE`, `docs/data/THIRD_PARTY.md`보다 오래되었으면, 예제의 명령이 오래된 까닭이 된 파일과 `pnpm run build:rust`를 적고 멈춥니다. 오래된 엔진이나 데이터로 조용히 띄우지 않게 하려는 것입니다.

## 보이는 화면

- 위에는 큐브에 넣을 계좌, 보기(축, 자리, 정면 보기, 되돌리기), 시점(시점 초기화, 자동 회전)이 있습니다.
- 처음에는 큐브 전체가 보입니다. 축과 자리를 고르면 그 단면이 큐브에서 나오고, 오른쪽(좁은 화면에서는 아래)에 그 단면의 표가 나옵니다.
- 블록이나 표의 칸을 누르면 그 칸을 고르고, 큐브와 표가 함께 표시합니다. 표의 칸은 화살표 키로 옮기고 Enter로 고릅니다. "행과 열 바꾸기"로 표를 뒤집습니다.
- 값은 페이지를 연 날의 제도입니다. 날짜를 바꾸는 UI는 없습니다.
- 색은 운영체제의 밝은 테마와 어두운 테마를 따릅니다.

## 3D를 쓸 수 없을 때

브라우저가 WebGL2를 주지 않으면 두 예제는 표만으로 보입니다.

- 3D 영역과 범례가 없고, "이 브라우저에서는 3D를 쓸 수 없어 표로만 보입니다."라는 안내가 나옵니다.
- 표가 없는 전체 보기 대신 첫 계좌의 단면 표로 시작합니다. 축 선택에 "전체"가 없습니다.
- 정면 보기, 되돌리기, 시점 조작은 쓸 수 없습니다. 계좌, 축, 자리를 바꾸고 표의 칸을 고르는 것은 그대로 됩니다.

Chrome에서 이 화면을 보려면 `--disable-3d-apis` 플래그를 붙여 Chrome을 띄우고 예제를 엽니다. 다른 Chrome 창이 떠 있으면 플래그가 먹지 않으므로 `--user-data-dir`로 따로 띄웁니다.

## 정적 파일로 빌드하기

```sh
pnpm --filter example-typescript build   # examples/typescript/dist
pnpm --filter example-rust build         # examples/rust/dist
pnpm --filter example-rust preview       # dist를 로컬 서버로 띄워 보기
```

`dist` 폴더를 정적 파일 서버에 그대로 올리면 됩니다. Rust 예제의 `dist`에는 wasm 파일이 있습니다. 서버는 `.wasm`을 `application/wasm` 형식으로 보내야 합니다. Rust 예제의 빌드도 `pnpm run build:rust`가 먼저 필요합니다.

## 문제가 생길 때

| 보이는 것 | 할 일 |
|---|---|
| `<저장소>/engines/rust/target/package/matrix_wasm_bg.wasm is not built.` | `pnpm run build:rust` |
| `<저장소>/engines/rust/target/package is older than <파일>.` | `pnpm run build:rust` |
| `pnpm run build:rust`가 Rust 버전이나 `wasm32-unknown-unknown`을 찾지 못함 | 위 "Rust 예제 띄우기"의 1번 |
| `rustup toolchain install`이 툴체인 이름이 없다며 실패함 | `rustup self update`로 rustup을 1.28 이상으로 올리고 1번을 다시 실행 |
| `pnpm run build:rust`가 wasm-pack, wasm-bindgen, wasm-opt를 받지 못함 | 네트워크를 확인하고 다시 실행 |
| 3D 큐브 대신 표만 보임 | 브라우저의 WebGL2와 하드웨어 가속 설정을 확인. 위 "3D를 쓸 수 없을 때" |

## 확인한 환경

#57에서 이 문서가 들어간 브랜치를 빈 폴더에 새로 받아, 이 문서의 명령만 차례로 실행했습니다. 환경은 macOS(Apple silicon), Node 26.14.0, pnpm 12.23.0, rustup 1.29.3입니다.

- 두 예제의 `dev`를 함께 띄워 포트 5173과 5174를 받았고, ego lite(Chromium 158)에서 두 페이지가 같은 단면 표를 보였습니다.
- `pnpm run build:rust` 전에는 Rust 예제의 명령이 "is not built" 안내를 내고 멈췄습니다.
- 처음 `pnpm run build:rust`는 약 14초 걸렸습니다. Rust 빌드 캐시는 없었고, wasm-pack이 받는 도구는 이미 받아 둔 상태였습니다.
- 두 예제의 `build`가 `dist`를 만들었고, Rust 예제의 `preview`는 `.wasm`을 `application/wasm`으로 보냈습니다.
- Chrome 158을 `--disable-3d-apis`로 띄우면 표만 보이고, 플래그 없이 띄우면 3D 영역이 보였습니다.
