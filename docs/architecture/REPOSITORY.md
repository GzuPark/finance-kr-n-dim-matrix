# 저장소 구조

이슈 [#58](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/58)의 결과물입니다. 두 엔진과 예제가 저장소의 어디에 놓이고 서로 무엇에 의존할 수 있는지 정합니다.

엔진 안의 모듈 구조와 도구는 엔진마다 정합니다. TypeScript 엔진은 이슈 [#45](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/45), Rust 엔진은 이슈 [#94](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/94)에서 정했고 [RUST_ENGINE.md](RUST_ENGINE.md)에 있습니다.

## 결정

| 항목 | 결정 |
|---|---|
| 나누는 단위 | 엔진과 예제. 폴더 이름은 언어 이름 |
| 엔진의 위치 | `engines/typescript`, `engines/rust` |
| 예제의 위치 | `examples/typescript`, `examples/rust` |
| 공용 자료 | `data/`, `schemas/`, `tests/contract/`를 루트에 그대로 둠 |
| 엔진 사이의 의존 | 없음 |
| 예제의 의존 | 같은 언어의 엔진 하나. 엔진의 공개 API만 사용 |
| 엔진과 데이터 | 엔진은 파일을 읽지 않고, 쓰는 쪽이 읽은 데이터를 받음 |
| 테스트 | 루트의 `pnpm test` 하나로 모든 검사를 실행 |
| CI | 경로로 나누지 않고 PR마다 모든 검사를 실행 |

## 패키지 구성

```text
engines/
  typescript/   TypeScript 엔진. Three.js로 그림
  rust/         Rust 엔진. WebAssembly로 빌드
examples/
  typescript/   TypeScript 엔진만 쓰는 예제
  rust/         Rust 엔진만 쓰는 예제
data/           규칙, 분류, 출처
schemas/        데이터와 기대 결과의 형식
tests/          데이터 검사, 두 엔진의 기대 결과, 두 엔진의 공개 API 비교(parity/), 측정 도구의 검사(benchmark/)
tools/          데이터 검사 도구, 두 엔진의 비교 측정 도구(benchmark/)
docs/           문서
```

지금 있는 것은 `engines/typescript`와 `engines/rust`입니다. 나머지 폴더는 그 패키지를 처음 만드는 이슈에서 생깁니다. 빈 폴더를 미리 만들지 않습니다.

| 패키지 | 맡는 일 | 만드는 이슈 |
|---|---|---|
| `engines/typescript` | 데이터 읽기, 조회, 3D 그리기, 상태를 바꾸는 API | #45 |
| `engines/rust` | 위와 같은 일을 Rust로 구현 | #95 |
| `examples/typescript` | 조작 UI와 HTML 표. TypeScript 엔진을 사용 | #55 |
| `examples/rust` | 조작 UI와 HTML 표. Rust 엔진을 사용 | #56 |
| 루트 | 데이터 검사, 스키마, 두 엔진이 맞춰야 할 기대 결과 | 이미 있음 |

## 이름

폴더 이름은 언어 이름으로 맞춥니다.

- `threejs`는 라이브러리 이름이고 `rust`는 언어 이름이라 둘은 기준이 다릅니다. Rust 쪽 렌더러는 #124에서 정하므로 라이브러리 이름으로는 지금 맞출 수 없습니다.
- 폴더를 나누는 실제 이유는 도구입니다. pnpm과 Cargo는 언어를 따라갑니다.
- TypeScript 엔진의 렌더러가 바뀌어도 폴더 이름은 그대로입니다.

`javascript`가 아니라 `typescript`입니다. 폴더는 사람이 고치는 소스를 담고, JavaScript는 빌드 결과물입니다. Rust 예제에도 WebAssembly를 올리는 JavaScript가 들어가므로 `javascript`라는 이름은 한쪽 엔진만 가리키지 못합니다.

패키지 이름은 아래와 같습니다.

| 폴더 | 패키지 이름 |
|---|---|
| `engines/typescript` | `matrix-engine-typescript` |
| `engines/rust` | crate `matrix-query`, `matrix-view`, `matrix-engine`, `matrix-render`, `matrix-wasm`, 그리고 구조 규칙 검사만 하는 `matrix-architecture`. [RUST_ENGINE.md](RUST_ENGINE.md). 내보내는 npm 패키지는 `@gzupark/matrix-engine-rust`. [RUST_PACKAGE.md](RUST_PACKAGE.md) |
| `examples/typescript` | `example-typescript` |
| `examples/rust` | `example-rust` |

라벨 `threejs`와 이슈 제목 "Three.js 엔진"은 그대로 둡니다. 무엇으로 만드는지를 말하는 이름이라 폴더 이름과 달라도 됩니다.

## 의존 방향

```mermaid
flowchart TD
  ex_ts[examples/typescript] --> en_ts[engines/typescript]
  ex_rs[examples/rust] --> en_rs[engines/rust]
  ex_ts -. 빌드할 때 읽음 .-> data[data/]
  ex_rs -. 빌드할 때 읽음 .-> data
  en_ts -. 테스트가 읽음 .-> contract[tests/contract/]
  en_rs -. 테스트가 읽음 .-> contract
  en_ts -. 테스트가 읽음 .-> data
  en_rs -. 테스트가 읽음 .-> data
  parity[tests/parity/] -. 검사가 가져옴 .-> en_ts
  parity -. 검사가 가져옴 .-> en_rs
```

실선은 코드의 의존이고 점선은 파일을 읽는 관계입니다.

지켜야 하는 규칙은 다섯 가지입니다.

1. 두 엔진은 서로 의존하지 않습니다. 코드, 빌드 결과물, 도구 설정을 공유하지 않습니다.
2. 예제는 같은 언어의 엔진 하나에만 의존합니다.
3. 예제는 엔진의 공개 API만 씁니다. 엔진 폴더 안의 파일을 상대 경로로 가져오지 않습니다.
4. 엔진은 예제에 의존하지 않습니다.
5. 엔진의 소스는 `data/`의 경로나 계좌, 상품의 ID를 담지 않습니다. 분류는 받은 데이터에서 읽습니다.

조회 규칙이 직접 이름을 부르는 값은 5번의 예외입니다. `eligibility` 항목과 `ineligible` 같은 상태가 여기에 듭니다. 이 값들은 [QUERY.md](../data/QUERY.md)와 [RECORDING.md](../data/RECORDING.md)가 정한 것이라 엔진이 알아야 합니다.

## 공용 자료를 쓰는 방법

`data/`, `schemas/`, `tests/contract/`는 어느 엔진에도 속하지 않으므로 루트에 둡니다. 패키지 안으로 복사한 사본을 저장소에 넣지 않습니다.

| 자료 | 쓰는 쪽 | 방법 |
|---|---|---|
| `data/` | 예제 | 빌드하거나 띄울 때 루트의 `data/`를 읽어 엔진에 넘김 |
| `data/` | 엔진의 테스트 | 실제 데이터를 읽을 수 있는지 확인할 때 루트에서 직접 읽음 |
| `tests/contract/` | 엔진의 테스트 | 루트에서 직접 읽어 `cases.json`의 기대 결과와 비교 |
| `schemas/` | 루트의 검사 | 엔진은 쓰지 않음 |

엔진은 파일을 읽지 않습니다. 쓰는 쪽이 읽은 데이터를 엔진에 넘깁니다. 브라우저와 테스트는 파일을 읽는 방법이 다르고, 엔진이 그 차이를 알 필요가 없기 때문입니다. 엔진이 받는 데이터의 모양은 엔진 이슈에서 정합니다.

엔진은 스키마 검사를 다시 하지 않습니다. 조회는 검증을 통과한 데이터를 받는다는 것이 [QUERY.md](../data/QUERY.md)의 전제입니다.

브라우저는 폴더의 파일 목록을 읽을 수 없습니다. TypeScript 예제는 Vite의 `import.meta.glob`으로 빌드할 때 `data/rules/*.json`을 모아 번들에 넣습니다(#55). 규칙 파일을 더해도 예제의 코드를 고치지 않습니다. 저장소 루트의 `data/`는 예제 폴더 밖이므로 개발 서버가 그 폴더를 읽도록 `vite.config.ts`에서 허용합니다. Rust 예제는 Rust 패키지의 `./data`를 가져옵니다(#56). 패키지를 빌드할 때 루트의 `data/`를 모두 담은 모듈이고, 쓰는 쪽이 패키지로 설치했을 때와 같은 길입니다([RUST_PACKAGE.md](RUST_PACKAGE.md) "데이터").

## pnpm과 Cargo의 범위

- pnpm workspace의 루트는 저장소 루트입니다. `engines/typescript`와 `examples/*`를 넣습니다. `examples/*`는 #55에서 더했습니다.
- TypeScript 예제는 엔진을 `workspace:*`로 의존하고, 엔진의 `package.json` `exports`가 가리키는 `src/index.ts`를 예제의 Vite가 함께 번들합니다. 엔진을 따로 빌드해 배포하는 단계는 없습니다.
- 루트 패키지는 지금처럼 데이터 검사를 가집니다.
- 루트 패키지는 Rust 엔진의 JS 쪽 빌드와 검사에 쓰는 도구도 가집니다. `wasm-pack`은 wasm을 묶고, `vite`와 `typescript`는 설치한 패키지를 번들러로 빌드하고 타입을 검사합니다([RUST_PACKAGE.md](RUST_PACKAGE.md) "설치해 쓰는 검사"). `engines/rust`는 pnpm 패키지가 아니므로 루트에 둡니다. TypeScript 엔진에도 `vite`와 `typescript`가 있지만 빌려 쓰지 않습니다. 두 엔진은 도구를 공유하지 않기 때문입니다.
- Cargo workspace의 루트는 `engines/rust`입니다. `target/`과 `node_modules/`가 서로 다른 폴더 아래에 생깁니다.
- `examples/rust`는 pnpm 패키지입니다. Rust 엔진의 빌드 결과물을 브라우저에 올리는 페이지이고 Cargo workspace에는 넣지 않습니다. 예제에는 Rust 코드가 없습니다(#56).
- Rust 예제는 엔진을 `link:../../engines/rust/target/package`로 의존합니다(#56). Rust 엔진의 빌드가 만드는 패키지를 설치한 패키지처럼 이름(`@gzupark/matrix-engine-rust`)으로 가져오고, 예제의 Vite가 wasm을 자산으로 내보냅니다. 패키지는 빌드해야 생기므로 처음에는 `pnpm run build:rust`를 먼저 합니다. 이 명령은 패키지만 만들고, `pnpm run test:rust`와 `pnpm test`도 같은 빌드를 합니다(#57). 링크는 `pnpm install` 때 대상이 없어도 만들어집니다. 예제의 `dev`, `build`, `test`는 먼저 `engines/rust/scripts/stale-package.mjs`를 돌려, 패키지가 없거나, Rust 소스나 패키지에 담기는 `data/`, `LICENSE`, `docs/data/THIRD_PARTY.md`보다 오래되었으면 그 명령을 적고 멈춥니다(#57). 오래된 엔진이나 데이터로 조용히 돌지 않게 하려는 것입니다. 루트의 공개 API 검사도 같은 스크립트로 확인합니다.

workspace 설정 파일은 패키지를 처음 만드는 이슈에서 만듭니다.

## 테스트와 CI

루트의 `pnpm test` 하나가 모든 검사를 실행합니다.

1. Rust 엔진의 테스트
2. pnpm workspace에 있는 패키지의 테스트
3. 루트의 검사(`tests/` 아래의 모든 `*.test.mjs`). 데이터 검사와 두 엔진의 공개 API를 견주는 검사(`tests/parity/`)

명령을 하나로 두는 이유는 "커밋하기 전에 전체 검사를 실행한다"는 규칙을 그대로 지킬 수 있어서입니다. 엔진 하나만 고칠 때 쓰는 패키지별 명령은 그 패키지의 구조 문서에 적습니다. 예제는 구조 문서가 따로 없으므로 여기에 적습니다. `pnpm --filter example-typescript test`, `pnpm --filter example-rust test`입니다. Rust 예제의 명령은 Rust 패키지를 빌드한 뒤에 돕니다(`pnpm run build:rust`).

Rust 엔진의 테스트는 #95에서, workspace 패키지의 테스트는 #45에서 연결했습니다. Rust 엔진의 테스트가 Rust 패키지(`engines/rust/target/package`)를 빌드하고, Rust 예제의 타입 검사와 루트의 공개 API 검사가 그 패키지를 읽습니다. 그래서 Rust 엔진의 테스트를 맨 앞에(#56), 루트의 검사를 맨 뒤에(#228) 둡니다. 한 범위로 `tests/` 아래를 모두 돌려, 하위 폴더에 더한 검사가 빠지지 않게 합니다. 공개 API 검사만 돌리면 Rust 패키지가 그 소스보다 오래되었을 때 `pnpm run build:rust`를 먼저 하라며 실패합니다. `pnpm test`를 실행하려면 rustup이 필요합니다. 버전은 `engines/rust/rust-toolchain.toml`이 정합니다.

CI는 같은 `pnpm test`를 PR마다 실행합니다. 바뀐 경로에 따라 검사를 건너뛰지 않습니다. `main`의 필수 검사가 `test` 하나이고, 지금은 검사가 빨라 나눌 이유가 없습니다. 검사가 느려져서 나누려면 건너뛴 필수 검사가 병합을 막지 않는지 먼저 확인합니다.

## 엔진과 예제의 경계

| 엔진 | 예제 |
|---|---|
| 데이터를 받아 조회 | `data/`를 읽어 엔진에 넘김 |
| canvas에 3D 그리기 | 단면 버튼, 계좌 체크박스 |
| 단면, 넣을 계좌, 선택을 바꾸는 API | 그 API를 부르는 조작 UI |
| 지금 단면의 값을 돌려주는 API | 그 값으로 만드는 HTML 표 |
| 3D를 쓸 수 없다는 오류 알림 | 3D 없이 표만으로 조회하는 화면 |

날짜를 바꾸는 API는 없습니다. 이슈 #53에서 만들었다가 보류했습니다. 두 예제는 페이지를 연 날의 날짜로 엔진을 만들고 날짜를 바꾸는 UI를 두지 않습니다(#55, #56).

엔진에는 브라우저에서 확인하는 최소 페이지만 둡니다. 이 페이지는 개발할 때 쓰는 것이고 예제가 아닙니다.

조회와 비교는 엔진만 구현합니다. 예제는 조회 규칙을 다시 만들지 않습니다.

## 의존 규칙을 검사로 지키기

규칙을 사람이 기억하는 대신 `pnpm test`가 잡게 합니다. 검사는 패키지가 생기는 이슈에서 만듭니다.

| 규칙 | 검사 방법 | 만드는 이슈 |
|---|---|---|
| 두 엔진은 서로 의존하지 않음 | `package.json`과 `Cargo.toml`의 의존 목록에 다른 엔진이 없는지 확인 | #45, #96 |
| 예제는 엔진 하나에만 의존 | 예제의 의존 목록에 엔진이 하나만 있는지 확인 | #55, #56 |
| 예제는 공개 API만 사용 | 소스의 import 가운데 패키지 폴더 밖을 가리키는 상대 경로가 없는지 확인 | #55, #56 |
| 엔진의 소스는 `data/`의 경로를 담지 않음 | 테스트가 아닌 엔진 소스를 구문 분석해 문자열에 `data/` 경로가 없는지 확인. 문자열을 이어 붙여 만든 경로는 잡지 못함 | #45, #96 |
| 엔진의 소스는 계좌, 상품의 ID를 담지 않음 | 자동 검사 없음. 아래 설명 참고 | 없음 |

마지막 규칙은 자동으로 다 잡지 못합니다. `general` 같은 ID는 흔한 낱말이라 소스에서 찾으면 잘못 걸리는 곳이 많습니다. 대신 `tests/contract/data/`가 실제 데이터에 없는 `sample_` ID를 쓰므로, 실제 ID에 기댄 엔진은 기대 결과 일부에서 틀립니다. 나머지는 리뷰에서 봅니다.

두 엔진을 비교하는 측정 도구는 `tools/benchmark/`에 둡니다. 위치는 #227에서 정했고, 도구는 #229에서 만들었습니다. 도구는 엔진을 가져오지 않습니다. 각 엔진의 확인 페이지를 그 엔진의 설정으로 빌드하고 브라우저로 띄워 잽니다. 그래서 위의 의존 규칙에 닿지 않습니다. 재는 방법은 [METHOD.md](../benchmark/METHOD.md)에 있습니다.

`tests/parity/`는 두 엔진을 함께 가져와 공개 API를 견줍니다(#228). 엔진이 아니라 루트의 검사이므로 "두 엔진은 서로 의존하지 않음"에 닿지 않습니다. 두 엔진의 코드는 이 검사를 모릅니다.

TypeScript와 Rust는 서로의 소스를 가져올 수 없어서 두 엔진이 코드를 공유할 길은 처음부터 좁습니다. 남는 길은 한쪽의 빌드 결과물을 다른 쪽이 쓰는 것이고, 위의 의존 목록 검사가 그 길을 막습니다.

## 검토한 대안

- **`packages/`와 `crates/`로 나누기.** 각 언어의 관례에 맞습니다. 엔진과 그 예제가 서로 다른 최상위 폴더로 흩어지고, 폴더 이름에서 엔진이 둘이라는 점이 보이지 않아 택하지 않았습니다.
- **예제를 엔진 폴더 안에 두기.** 엔진과 예제가 가까워 고치기 편합니다. 예제가 엔진의 내부 파일을 바로 가져오기 쉬워지고, "예제마다 엔진 하나만 사용"을 폴더로 확인할 수 없어 택하지 않았습니다.
- **폴더 이름을 `threejs`와 `rust`로.** 라벨과 이슈 제목에 맞습니다. 기준이 라이브러리와 언어로 갈려 택하지 않았습니다.
- **조회 코드를 두 엔진이 공유하기.** 조회를 한 번만 만들면 됩니다. 두 엔진을 따로 만들어 비교한다는 계획과 어긋나 택하지 않았습니다. 같은 결과를 내는지는 `tests/contract/`로 확인합니다.
- **두 예제의 화면 코드를 공유하기.** 표와 조작의 코드가 두 예제에 같게 들어 있습니다. 공유하는 패키지를 두면 예제가 저장소 안의 패키지를 둘 의존하게 되어 "예제는 엔진 하나에만 의존"을 어기고, 한쪽 예제를 고칠 때 다른 엔진의 예제가 함께 바뀝니다. 그래서 Rust 예제(#56)는 TypeScript 예제의 코드를 옮겨 엔진의 이름과 타입 이름만 바꿨습니다. 두 예제가 같은 조작에서 같은 값을 보이는지는 브라우저에서 모든 단면을 견주어 확인했습니다(#56 이슈 댓글).
- **Rust 예제가 확인 페이지처럼 Vite의 `alias`로 패키지를 가져오기.** 번들러에서는 같게 돌지만 `tsc`가 타입을 찾지 못해 `paths`를 따로 적어야 합니다. `link:`는 `node_modules`에 패키지를 두어 번들러와 `tsc`가 설치한 패키지처럼 찾으므로 택했습니다.
- **Rust 검사를 `pnpm test`에서 빼기.** Rust 도구 없이도 `pnpm test`가 돌아갑니다. "전체 검사"가 명령 두 개가 되고 한쪽을 잊기 쉬워 택하지 않았습니다.

## 지금 정하지 않은 것

- TypeScript 엔진의 모듈 구조, 번들러, 테스트 실행기. 이슈 #45
- Rust 엔진의 렌더러. 이슈 #124
- 임의 N차원 축 선택 같은 범용화와 저장소 분리. 범위 밖
