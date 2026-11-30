# Rust 엔진의 구조

이슈 [#94](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/94)의 결과물입니다. `engines/rust` 안의 crate, 의존 방향, JS와 맞닿는 경계, 상태, 도구를 정합니다.

패키지의 위치와 패키지 사이의 규칙은 [REPOSITORY.md](REPOSITORY.md)에 있습니다. 조회와 값 계산의 규칙은 [QUERY.md](../data/QUERY.md), [CELL_VALUE.md](../view/CELL_VALUE.md), [DISPLAY.md](../view/DISPLAY.md)가 정합니다. 이 문서는 그 규칙을 Rust에서 어디에 두는지만 정합니다.

이 엔진은 다른 웹 프로젝트가 패키지로 설치해 JS에서 부르는 것이 핵심입니다. 그래서 밖에서 부르는 모양을 먼저 보고 안쪽 구조를 거기에 맞췄습니다.

## 결정

| 항목 | 결정 |
|---|---|
| crate | `matrix-query`, `matrix-view`, `matrix-engine`, `matrix-render`, `matrix-wasm` 다섯 개 |
| 의존 방향 | `wasm` → `render` → `engine` → `view` → `query`. 건너뛸 수 있는 길과 막는 길은 아래 표 |
| 브라우저 | `query`, `view`, `engine`은 `wasm-bindgen`, `web-sys`, `js-sys`를 모름. 건너서 들어오는 의존도 없음 |
| 포트 | `Scene` 하나. `engine`이 정의하고 `render`가 구현함 |
| 조립하는 곳 | `matrix-wasm` 한 곳 |
| 엔진의 알림 | 엔진은 밖을 부르지 않고 무엇이 바뀌었는지만 돌려줌. JS에 알리는 일은 `matrix-wasm`이 함 |
| 받는 데이터 | 파일의 글자. 질의는 JS 객체 하나 |
| 돌려주는 값 | 계약 사례와 같은 키의 JS 객체. TypeScript 타입은 Rust 타입에서 만듦 |
| 오류 | 이름으로 구분하는 JS `Error`. 3D를 쓸 수 없는 것은 값으로 돌려줌 |
| panic | 테스트가 아닌 코드에서 금함. lint가 지킴 |
| 소수 | 직접 만든 정수 기반 소수. 부동소수 없음 |
| 테스트 | 경계 안쪽은 네이티브 `cargo test`, 경계는 빌드한 패키지를 Node에서 |

## crate

```text
engines/rust/
  Cargo.toml        workspace
  crates/
    query/          matrix-query    데이터 합치기, 칸 조회, 두 날짜 비교, 전체와 단면 조회
    view/           matrix-view     값 하나와 각주, 표의 각주 번호, 단면의 값, 큐브의 화면 모델
    engine/         matrix-engine   엔진의 상태와 바뀌는 규칙, Scene 포트
    render/         matrix-render   Scene을 구현해 화면 모델을 그림
    wasm/           matrix-wasm     JS API, 오류, 알림, 만들고 없애기, 조립
```

```mermaid
flowchart LR
  wasm[matrix-wasm] --> render[matrix-render]
  wasm --> engine[matrix-engine]
  wasm --> view[matrix-view]
  wasm --> query[matrix-query]
  render --> engine
  render --> view
  engine --> view
  engine --> query
  view --> query
```

| crate | 맡는 일 | 바뀌는 이유 | 쓸 수 있는 crate | 브라우저 |
|---|---|---|---|---|
| `matrix-query` | 받은 글자를 규칙으로 읽어 합침. 칸 조회, 두 날짜 비교, 전체와 단면 조회, 항목 자신의 규칙이 있는지 | QUERY.md | 없음 | 모름 |
| `matrix-view` | 값 하나와 각주, 글자, 표의 각주 번호, 단면의 값, 큐브의 화면 모델 | CELL_VALUE.md, DISPLAY.md | `query` | 모름 |
| `matrix-engine` | 엔진의 상태, 상태가 바뀌는 규칙, 다시 계산할 범위, `Scene` 포트 | 상태의 규칙 | `query`, `view` | 모름 |
| `matrix-render` | `Scene`의 구현. 카메라, 움직임, 화면 좌표에서 칸 찾기, 글자 | 렌더러의 선택(#124) | `view`, `engine` | 앎 |
| `matrix-wasm` | JS API, 질의의 모양 검사, 오류, 알림, 만들고 없애기, 어느 `Scene`을 쓸지 | JS와의 약속 | 모두 | 앎 |

- `render`는 `query`를 쓰지 않습니다. 렌더러가 조회 결과를 직접 읽으면 상태를 해석하는 곳이 둘이 됩니다. 렌더러가 알아야 하는 것은 모두 화면 모델에 담깁니다. TypeScript 엔진과 같은 이유입니다.
- `engine`은 `render`를 모릅니다. `engine`이 정의한 `Scene`을 `render`가 구현합니다. 안쪽 crate가 바깥 crate를 모르게 하려는 것입니다.
- 브라우저 crate는 `render`와 `wasm`만 씁니다. 그래서 조회, 값 계산, 상태는 브라우저 없이 `cargo test`로 테스트됩니다.
- crate의 이름은 `matrix-` 다음에 맡는 일입니다. 패키지로 내보낼 때의 이름은 #115에서 정합니다.

### 다섯으로 나눈 이유

- **crate의 경계만 Cargo가 지킵니다.** 한 crate 안의 모듈은 서로를 가져올 수 있습니다. "조회는 화면 모델을 모른다"를 모듈로만 나누면 그 규칙을 지키는 검사를 따로 만들어야 합니다. TypeScript 엔진은 그 검사를 소스의 구문을 읽어 만들었습니다(`test/boundaries.test.ts`). crate로 나누면 `Cargo.toml`에 적지 않은 의존은 컴파일되지 않습니다.
- **crate마다 바뀌는 이유가 하나입니다.** 표의 "바뀌는 이유"가 문서 하나나 결정 하나에 대응합니다. 조회 규칙이 바뀌면 `query`만, 렌더러를 바꾸면 `render`만 바뀝니다.
- **crate마다 lint를 따로 걸 수 있습니다.** 부동소수 금지는 `query`와 `view`에만 겁니다. 화면의 자리와 카메라는 부동소수를 써야 하기 때문입니다.
- **#4의 sub-issue가 이 경계로 나뉘어 있습니다.** 조회(#97~#103), 값 하나와 단면의 값(#104~#109), 화면 모델(#110~#113), 엔진(#114, #118, #119), 렌더러(#125~#139), 바인딩(#116, #117, #120, #121)입니다. 각 crate는 그 crate가 처음 필요한 이슈에서 만듭니다. 빈 crate를 미리 만들지 않습니다.
