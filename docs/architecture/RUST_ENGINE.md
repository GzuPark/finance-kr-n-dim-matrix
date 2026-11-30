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

## crate 안의 모듈

- `lib.rs`는 모듈을 모두 비공개(`mod cell;`)로 두고, 밖에 내보일 것만 `pub use`로 다시 내보냅니다. 다른 crate는 모듈 안의 파일을 가져올 수 없고, 가져오려 하면 컴파일되지 않습니다.
- crate 안에서 모듈끼리 쓰는 것은 `pub(crate)`입니다.
- 모듈의 이름은 그 모듈이 아는 개념입니다(`cell`, `diff`, `footnote`, `decimal`). 실행 순서의 이름(`load`, `transform`)으로 나누지 않습니다. 같은 규칙을 지키는 코드가 여러 단계에 흩어지기 때문입니다.
- 모듈이 커져 하위 개념이 생기면 디렉터리(`cube/`)로 바꾸고 하위 모듈도 비공개로 둡니다.
- 동작을 확인하는 테스트는 `crates/<crate>/tests/`에 두고 공개 API만 씁니다. 비공개 함수의 테스트(`#[cfg(test)]`)는 그 함수가 문서가 정한 규칙 하나일 때만 둡니다. 예: 축이 만나는 꼭짓점 고르기
- 모든 crate에 `#![forbid(unsafe_code)]`를 둡니다.

## 포트와 DI

포트는 `Scene` 하나입니다.

```rust
// matrix-engine
/// 엔진이 그리는 쪽에 바라는 것. 엔진이 부르는 쪽이므로 엔진이 정의한다.
pub trait Scene {
    /// 그림을 `input`에 맞춤. 같은 입력을 두 번 받아도 같은 그림이다.
    fn apply(&mut self, input: SceneInput<'_>);
    /// 시점을 처음으로 되돌림. 상태가 아니라 명령이므로 `SceneInput`에 없다.
    fn reset_camera(&mut self);
}

pub struct SceneInput<'a> {
    pub model: &'a CubeModel,
    pub auto_rotate: bool,
    pub front_locked: bool,
}

/// 그리는 쪽이 알리는 것. 누른 칸과 가리킨 칸.
pub enum SceneEvent { Pick(Option<CellRef>), Hover(Option<HoverPoint>) }
```

- **정의하는 곳.** `matrix-engine`입니다. `matrix-render`가 `engine`에 의존해 구현합니다. 엔진은 렌더러를 모릅니다.
- **구현하는 곳.** 실제로는 `matrix-render`의 구현 하나, 테스트에서는 받은 입력을 기록하는 구현입니다. 구현이 둘이고 엔진의 테스트가 그리기 없이 돌아야 하므로 trait를 둡니다.
- **조립하는 곳.** `matrix-wasm`이 canvas에서 `matrix-render`의 구현을 만들어 엔진에 넣습니다. 실제 렌더러의 이름이 나오는 곳은 여기 한 곳입니다.
- **동적 디스패치.** 엔진은 `Option<Box<dyn Scene>>`를 가집니다. 붙이지 않은 엔진이 있고, 다시 붙이면 바뀌고, 테스트에서 바꿔 끼우기 때문입니다. `Engine<S: Scene>`으로 두면 엔진의 모든 시그니처와 바인딩에 타입 인자가 붙고, 얻는 것은 상태가 바뀔 때마다 한 번의 간접 호출을 줄이는 것뿐입니다.
- **넣는 것은 그림 전체입니다.** 자동 회전, 정면 회전 고정을 따로 바꾸는 메서드를 두지 않습니다. 엔진은 바뀔 때마다 지금의 그림 전체를 `apply`로 넘깁니다. 그래서 붙이기 전에 정한 값이 붙일 때 적용되는 일에 따로 코드가 필요 없습니다.
- **자원을 푸는 것은 `Drop`입니다.** `Scene`에 `dispose`가 없습니다. 엔진이 `Scene`을 버리면 GPU 자원과 canvas의 이벤트 처리가 함께 풀립니다.

#94가 후보로 든 것 가운데 포트로 두지 않은 것입니다.

| 후보 | 결정 | 이유 |
|---|---|---|
| 프레임 시간 | 값 | 렌더러 안의 일입니다. 움직임과 자동 회전을 계산하는 순수 함수가 시간을 숫자로 받고, 테스트는 숫자를 넘깁니다. 시계 trait는 감추는 것 없이 층만 늘립니다 |
| 글자 크기 재기 | 함수 인자 | 렌더러 안에서 글자를 맞추는 함수가 재는 함수를 인자로 받습니다(`impl Fn`, 정적 디스패치). 엔진과 화면 모델은 글자를 재지 않습니다 |
| 움직임 줄이기 설정 | 값 | 렌더러가 붙일 때 읽어 움직임의 시간을 정하는 함수에 넘깁니다. 엔진은 움직이지 않으므로 몰라도 됩니다 |
| `view`가 읽는 조회 | trait 없음 | `view`는 `&Matrix`를 받습니다. 조회는 순수하고 빠르며, 계약 사례의 고정된 데이터로 진짜 `Matrix`를 만들 수 있습니다. 가짜를 두면 규칙의 사본을 테스트하게 됩니다 |
| 알림 | trait 없음 | 엔진은 밖을 부르지 않습니다. 아래 "엔진의 상태" |

trait를 더하는 기준은 둘입니다. 구현이 둘 이상이거나, 테스트에서 바꿔 끼워야 하는 바깥(브라우저, GPU)일 때입니다. 둘 다 아니면 함수나 값으로 넘깁니다.
