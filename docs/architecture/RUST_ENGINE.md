# Rust 엔진의 구조

이슈 [#94](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/94)의 결과물입니다. `engines/rust` 안의 crate, 의존 방향, JS와 맞닿는 경계, 상태, 도구를 정합니다.

패키지의 위치와 패키지 사이의 규칙은 [REPOSITORY.md](REPOSITORY.md)에 있습니다. 조회와 값 계산의 규칙은 [QUERY.md](../data/QUERY.md), [CELL_VALUE.md](../view/CELL_VALUE.md), [DISPLAY.md](../view/DISPLAY.md)가 정합니다. 이 문서는 그 규칙을 Rust에서 어디에 두는지만 정합니다.

이 엔진은 다른 웹 프로젝트가 패키지로 설치해 JS에서 부르는 것이 핵심입니다. 그래서 밖에서 부르는 모양을 먼저 보고 안쪽 구조를 거기에 맞췄습니다.

## 결정

| 항목 | 결정 |
|---|---|
| crate | `matrix-query`, `matrix-view`, `matrix-engine`, `matrix-render`, `matrix-wasm` 다섯 개. 구조 규칙 검사만 하는 `matrix-architecture`가 따로 있음 |
| 의존 방향 | `wasm` → `render` → `engine` → `view` → `query`. 건너뛸 수 있는 길과 막는 길은 아래 표 |
| 브라우저 | `query`, `view`, `engine`은 `wasm-bindgen`, `web-sys`, `js-sys`를 모름. 건너서 들어오는 의존도 없음 |
| 포트 | `Scene` 하나. `engine`이 정의하고 `render`가 구현함 |
| 조립하는 곳 | `matrix-wasm` 한 곳 |
| 엔진의 알림 | 엔진은 밖을 부르지 않고 무엇이 바뀌었는지만 돌려줌. JS에 알리는 일은 `matrix-wasm`이 함 |
| 받는 데이터 | 파일을 `JSON.parse`한 값(TypeScript 엔진과 같음, #204). 질의는 JS 객체 하나 |
| 돌려주는 값 | 계약 사례와 같은 키의 JS 객체. TypeScript 타입은 Rust 타입에서 만듦 |
| 오류 | 진입점이 내보내는 `DataError`, `QueryError` class의 JS `Error`(TypeScript 엔진과 같음, #204). 3D를 쓸 수 없는 것은 값으로 돌려줌 |
| panic | 테스트가 아닌 코드에서 금함. lint가 지킴 |
| 소수 | 직접 만든 정수 기반 소수. 부동소수 없음 |
| 테스트 | 경계 안쪽은 네이티브 `cargo test`, 경계는 빌드한 패키지를 Node에서 |

## crate

```text
engines/rust/
  Cargo.toml        workspace
  crates/
    query/          matrix-query    데이터 합치기, 칸 조회, 두 날짜 비교, 전체와 단면 조회, 남는 항목
    view/           matrix-view     값 하나와 각주, 표의 각주 번호, 단면의 값, 큐브의 화면 모델
    engine/         matrix-engine   엔진의 상태와 바뀌는 규칙, Scene 포트
    render/         matrix-render   Scene을 구현해 화면 모델을 그림
    wasm/           matrix-wasm     JS API, 오류, 알림, 만들고 없애기, 조립
    architecture/   matrix-architecture  구조 규칙 검사. 테스트만 있음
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
| `matrix-query` | 받은 글자를 규칙으로 읽어 합침. 칸 조회, 두 날짜 비교, 전체와 단면 조회, 항목 자신의 규칙이 있는지와 남는 항목 | QUERY.md | 없음 | 모름 |
| `matrix-view` | 값 하나와 각주, 글자, 표의 각주 번호, 단면의 값, 큐브의 화면 모델 | CELL_VALUE.md, DISPLAY.md | `query` | 모름 |
| `matrix-engine` | 엔진의 상태, 상태가 바뀌는 규칙, 다시 계산할 범위, `Scene` 포트 | 상태의 규칙 | `query`, `view` | 모름 |
| `matrix-render` | `Scene`의 구현. 카메라, 움직임, 화면 좌표에서 칸 찾기, 글자 | 렌더러의 선택(#124) | `view`, `engine` | 앎 |
| `matrix-wasm` | JS API, 질의의 모양 검사, 오류, 알림, 만들고 없애기, 어느 `Scene`을 쓸지 | JS와의 약속 | 모두 | 앎 |
| `matrix-architecture` | 구조 규칙 검사. 테스트만 있고 배포하지 않음 | 구조 규칙 | 없음 | 모름 |

- `render`는 `query`를 쓰지 않습니다. 렌더러가 조회 결과를 직접 읽으면 상태를 해석하는 곳이 둘이 됩니다. 렌더러가 알아야 하는 것은 모두 화면 모델에 담깁니다. TypeScript 엔진과 같은 이유입니다.
- `engine`은 `render`를 모릅니다. `engine`이 정의한 `Scene`을 `render`가 구현합니다. 안쪽 crate가 바깥 crate를 모르게 하려는 것입니다.
- 브라우저 crate는 `render`와 `wasm`만 씁니다. 그래서 조회, 값 계산, 상태는 브라우저 없이 `cargo test`로 테스트됩니다.
- crate의 이름은 `matrix-` 다음에 맡는 일입니다. 패키지로 내보낼 때의 이름은 `@gzupark/matrix-engine-rust`입니다([RUST_PACKAGE.md](RUST_PACKAGE.md)).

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
- `unsafe` 코드는 workspace의 lint(`unsafe_code = "forbid"`)가 모든 crate에서 금합니다.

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

## 엔진의 상태

`matrix-engine`의 `Engine`이 상태를 값 하나로 가집니다.

```rust
pub struct EngineState {
    date: Day,                  // 만들 때 정하고 바꾸지 않음
    accounts: AccountSet,       // 분류의 순서, 중복 없음
    view: CubeView,
    selection: Option<CellRef>, // 지금 화면 모델에서 고를 수 있는 칸만
    auto_rotate: bool,
    front_locked: bool,         // 처음에는 true
}

/// 값 하나이므로 "단면 없는 정면"을 적을 수 없다.
pub enum CubeView { Full, Slice(SliceRef), Front(SliceRef) }

/// 축과 ID가 함께 다닌다.
pub enum SliceRef { Account(AccountId), Product(ProductId), Metric(MetricId) }
```

- `CubeView`, `SliceRef`, `CellRef`는 화면 모델의 말이므로 `matrix-view`에 있고 엔진이 가져다 씁니다.
- 조회일을 바꾸는 API와 정부안 포함을 켜는 API는 없습니다. TypeScript 엔진이 #53에서 보류한 것과 같고, #4의 comment에 이유가 있습니다.
- 상태를 바꾸는 메서드는 모두 `Outcome`(`Changed` 또는 `Unchanged`)을 돌려줍니다. 같은 값으로 바꾸면 `Unchanged`입니다.
- 상태를 바꾸는 곳은 `commit` 하나입니다. 검사를 통과한 뒤 다음 상태를 완전히 만들고(보기가 전체로 돌아가는 것, 선택이 지워지는 것 포함) 그다음에 한 번에 바꿉니다. 그래서 실패한 변경은 아무것도 바꾸지 않고, 계좌 변경 때문에 보기와 선택이 함께 바뀌어도 알림은 하나입니다.

다시 계산하는 범위는 `commit`이 앞의 상태와 다음 상태를 견주어 한 곳에서 정합니다.

| 바뀐 것 | 조회 결과와 남길 항목 | 화면 모델 | `Scene::apply` |
|---|---|---|---|
| 넣은 계좌 | 다시 계산 | 다시 계산 | 부름 |
| 보기, 선택 | 그대로 | 다시 계산 | 부름 |
| 자동 회전, 정면 회전 고정 | 그대로 | 그대로 | 부름 |
| 없음 | 그대로 | 그대로 | 부르지 않음 |

조회 결과와 화면 모델은 엔진만 가지고 상태에서 만들어집니다. 다른 곳에 사본이 없으므로 서로 어긋나지 않습니다.

### 알림

엔진은 밖을 부르지 않습니다. 알림의 듣는 쪽을 가지지 않고, 무엇이 바뀌었는지를 돌려줄 뿐입니다. JS의 듣는 쪽은 `matrix-wasm`이 가지고, 엔진의 메서드가 돌아오고 Rust의 빌림이 모두 풀린 뒤에 부릅니다. 이렇게 하면 세 가지가 구조로 지켜집니다.

- 듣는 쪽이 던져도 상태는 이미 바뀐 뒤라 깨지지 않습니다.
- 듣는 쪽 안에서 엔진을 다시 불러도 빌림이 겹치지 않아 panic하지 않습니다.
- 실패한 변경은 `commit`에 닿지 않으므로 알림도 없습니다.

`matrix-wasm`이 내보이는 메서드는 모두 `&self`를 받고, 안에서 `RefCell`을 짧게 빌립니다. wasm-bindgen은 `&mut self` 메서드를 부르는 동안 객체를 빌려 두므로, 그 사이 듣는 쪽이 같은 객체를 부르면 오류가 납니다. 듣는 쪽이 던진 예외는 TypeScript 엔진처럼 상태를 바꾼 호출에서 그대로 던집니다. 그 뒤의 듣는 쪽은 부르지 않고, 아직 알리지 않은 변경도 버립니다. 화면을 눌러 고른 변경처럼 호출한 쪽이 없는 알림의 예외만 `reportError`로 알립니다.

| 상태 | 가진 곳 | 바꾸는 곳 |
|---|---|---|
| 합친 데이터 | `matrix-query`의 `Matrix`. 만든 뒤 바뀌지 않음 | 없음 |
| 엔진의 상태, 조회 결과, 화면 모델 | `matrix-engine`의 `Engine` | `commit` |
| GPU 자원, 카메라, 움직임, 포인터 | `matrix-render`의 `Scene` 구현 | 그 구현 |
| JS의 듣는 쪽 | `matrix-wasm`의 `Engine` | 알림 받기와 멈추기 |

### 만든 것

이슈 [#114](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/114)에서 `matrix-engine` crate를 만들었습니다. 위의 결정 가운데 canvas 없이 만들고, 넣을 계좌를 바꾸고, 바뀐 것을 알리는 데까지입니다.

```rust
let mut engine = Engine::new(Rc::clone(&matrix), "2026-01-01")?; // 기본 계좌
engine.state();                          // EngineState: date(), accounts()
engine.model();                          // 지금 큐브의 화면 모델
engine.set_accounts(&["general"])?;      // Outcome::Changed 또는 Unchanged
engine.attach(Box::new(scene));          // 붙이면 지금의 그림을 바로 넘김
engine.detach();                         // Scene을 버림. 여러 번 불러도 같음(#125)
engine.reset_camera();                   // 붙인 Scene의 시점을 처음으로. 붙이지 않았으면 아무 일도 없음(#128)
engine.set_auto_rotate(true);            // Outcome. 조회하지 않고 Scene에 알림(#129)
engine.set_front_locked(false);          // Outcome. 정면 회전 잠금. 처음에는 true(#135)
```

- `Engine::new`는 `Rc<Matrix>`와 조회일을 받습니다. 처음 넣는 계좌는 #102의 기본 선택입니다. 날짜가 틀리면 `SliceError::Query`입니다.
- `set_accounts`는 받은 계좌를 분류의 순서로, 겹치지 않게 넣습니다. 순서만 다르거나 겹친 같은 계좌는 `Unchanged`입니다. 분류에 없는 계좌는 `SliceError::Query`이고 상태, 화면 모델, 그림이 모두 그대로입니다.
- 상태를 바꾸는 곳은 `commit` 하나입니다. 다음 상태만 받아 앞의 상태와 견줍니다. 같으면 조회하지 않고 `Unchanged`를 돌려줍니다. 다르면 화면 모델을 그 상태 하나에서만 만들고(`model_of`), 조회가 거절하면 아무것도 바꾸지 않고 오류를 돌려줍니다. 만들어지면 상태와 화면 모델을 함께 바꾸고 붙은 `Scene`의 `apply`를 부른 뒤 `Changed`를 돌려줍니다. 화면 모델의 입력이 상태의 필드뿐이므로, 상태가 같은데 그림이 달라지는 일이 구조로 생기지 않습니다. 위 "다시 계산하는 범위"의 표에서 "없음"의 줄과 같습니다.
- `set_accounts`는 받은 계좌를 분류의 순서로 겹치지 않게 늘어놓아 다음 상태를 만듭니다. 분류에 없는 계좌는 뒤에 남겨 다음 상태가 지금과 달라지게 하므로, 조회까지 가서 `QueryError`로 거절됩니다. 계좌의 검사는 조회 한 곳이 합니다.
- 오류는 `matrix-view`의 `SliceError`입니다. 보기를 바꾸는 #118에서 `NotInCube`도 같은 길로 나오기 때문입니다.
- 테스트는 `engines/rust`에서 `cargo test -p matrix-engine`입니다. `tests/engine.rs`가 만들기, 계좌 바꾸기, 같은 값, 실패한 변경을, `tests/scene.rs`가 받은 그림을 기록하는 `Scene`으로 붙일 때와 바뀔 때만 그림이 넘어가는 것을 확인합니다.

위의 설계와 지금 코드가 다른 점입니다. 모두 그 일을 하는 이슈에서 더합니다.

- `EngineState`는 `date`, `accounts`, `view`, `selection`, `auto_rotate`(#129), `front_locked`(#135)를 가집니다. `set_auto_rotate`와 `set_front_locked`는 위 "다시 계산하는 범위"의 표대로 조회하지 않고 `Scene::apply`만 부릅니다.
- 엔진은 조회 결과를 따로 가지지 않고 상태가 바뀔 때마다 화면 모델을 조회 한 번으로 다시 만듭니다. 그래서 위 "다시 계산하는 범위"의 표와 달리 보기만 바뀌어도 조회합니다. 조회 결과를 남겨 두는 일은 느려진 것을 잰 뒤에 합니다.
- `date`는 `Day`가 아니라 `String`입니다. `matrix-query`가 `Day`를 공개하지 않고, 날짜의 검사는 조회가 맡기 때문입니다.
- `accounts`는 `AccountSet`이 아니라 `Vec<String>`입니다. 분류의 순서와 겹치지 않음은 조회(`grid`)가 고른 계좌를 그대로 담아 지킵니다. 계좌를 받는 길이 `set_accounts` 하나라 따로 타입을 두지 않았습니다.
- `SceneInput`은 `model`, `auto_rotate`(#129), `front_locked`(#135)를 가집니다. `Scene`에는 `apply`와 `reset_camera`(#128)가 있습니다.
- 그리는 쪽이 알리는 `SceneEvent`는 가리킨 칸(`Hover`, #138)과 누른 칸(`Pick`, #139)입니다. `Scene` trait를 거치지 않고, `matrix-render`의 `attach`가 받는 함수(`Tell`)로 `matrix-wasm`에 바로 갑니다. 엔진은 밖을 부르지 않기 때문입니다. 누른 칸은 `matrix-wasm`이 아래 "선택"의 `select`로 엔진에 넘기므로, 고르는 길은 하나입니다. 아래 "가리킨 칸"과 "눌러서 고르기".
- 알림 받기와 멈추기는 위 "알림"의 결정대로 `matrix-wasm`이 합니다(#117). 엔진은 `Outcome`으로 바뀌었는지만 알립니다.

### 보기

이슈 [#118](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/118)에서 보기를 바꾸고 되돌리고, 지금 단면의 값을 읽는 길을 더했습니다. 규칙은 DISPLAY.md의 "단면 분리"입니다.

```rust
engine.set_view(CubeView::Front(SliceRef::Account("general".to_owned())))?;
engine.back()?;                          // 정면 → 같은 단면 → 전체
engine.state().view();                   // 지금의 CubeView
engine.slice(Some(situation))?;          // 지금 단면의 값. 전체 보기에서는 None
```

- `set_view`는 다음 상태의 `view`만 바꿔 `commit`에 넘깁니다. 보기가 성립하는지는 `cube`가 #111의 고를 수 있는 단면 목록(`Shape::has_slice`)으로 정하고, 큐브에 없는 단면은 `SliceError::NotInCube`이며 아무것도 바뀌지 않습니다. 같은 보기는 `Unchanged`입니다.
- `back`이 어디로 가는지는 `engine.rs`의 `back_of` 한 곳이 보기의 종류마다 정합니다. 정면은 같은 축과 ID의 단면으로, 단면은 전체로, 전체는 그대로 가서 `Unchanged`입니다.
- `set_accounts`는 보기를 그대로 두고 `commit`합니다. 새 계좌의 큐브에 그 단면이 없어 `NotInCube`가 나오면 보기를 전체로 바꾼 다음 상태로 다시 `commit`합니다. 단면의 계좌를 뺀 때, 단면의 항목이 큐브에서 빠진 때, 계좌를 모두 뺀 때가 여기에 듭니다. 첫 `commit`은 실패하면 아무것도 바꾸지 않으므로, 계좌와 보기가 함께 바뀌어도 `Outcome`과 그림은 하나입니다. 보기가 전체로 돌아갈 때만 조회를 한 번 더 합니다.
- `slice`는 `view`가 단면이나 정면일 때 그 단면을 상태의 날짜와 계좌로 `matrix_view::slice`(#109)에 넘깁니다. `situation`은 부르는 쪽이 고르고 상태에 두지 않습니다.
- `CubeView`와 `SliceRef`는 `Serialize`와 feature `ts`의 `ts_rs::TS`를 가집니다. JS에서는 `{ mode: "full" }`, `{ mode: "slice" | "front", axis, id }`입니다. TypeScript 엔진의 `CubeView`와 같은 모양입니다.
- `setView`는 이 모양만 받습니다. 전체 보기에 `axis`나 `id`가 있으면 단면을 뜻했을 수 있으므로 잘못된 보기로 알립니다. 어느 키가 틀렸는지는 `mode`에 따라 달라지므로, 틀린 보기는 `key`가 `view`인 `invalid_argument` 하나로 알립니다.
- 선언의 `SelectableSituation`은 `Situation`의 variant 이름에서, `slice`가 읽는 값은 `Situation::id()`에서 나옵니다. 둘이 어긋나지 않는지 `crates/wasm/src/types.rs`의 테스트가 확인합니다.
- 테스트는 `tests/view.rs`가 보기 바꾸기, 되돌리기, 계좌 변경 때의 규칙, 단면의 값을, `tests/scene.rs`가 계좌와 보기가 함께 바뀌어도 그림이 한 번 넘어가는 것을 확인합니다. `situation`이 전달되는지 보려고 `tests/support`의 데이터에 그 상황의 규칙을 하나 두었습니다.

### 선택

이슈 [#119](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/119)에서 칸을 고르고 지우는 길을 더했습니다. 규칙은 DISPLAY.md의 "칸 고르기"입니다.

```rust
engine.select(Some(CellRef {
    account: "general".to_owned(),
    product: Some("stock".to_owned()), // 계좌 단위 항목이면 None
    metric: "tax".to_owned(),
}))?;
engine.state().selection();   // Option<&CellRef>
engine.select(None)?;         // 지우기
```

- 칸은 좌표 `CellRef`(계좌, 있으면 상품, 항목)로 가리킵니다. 따로 ID를 만들지 않습니다. 화면 모델의 말이므로 `matrix-view`에 있습니다.
- 고를 수 있는지는 화면 모델이 정합니다. `CubeQuery`의 `selection`이 가리키는 칸이 모델에 있고 흐리지 않으면 그 칸의 `selected()`가 참이고, 아니면 `cube`가 `SliceError::NotSelectable`을 돌려줍니다. 큐브에 없는 칸, 넣지 않은 계좌의 칸, 흐린 칸, 전체 보기의 계좌 단위 항목 칸이 여기에 듭니다. 블록이 없는 빈 칸은 고를 수 있습니다. 엔진은 따로 계산하지 않고 `commit`에서 모델을 만들 때 이 오류를 받습니다.
- `select`는 다음 상태의 `selection`만 바꿔 `commit`합니다. 고를 수 없는 칸은 오류이고 아무것도 바뀌지 않습니다. 같은 칸이나, 선택이 없을 때의 `None`은 `Unchanged`입니다.
- 계좌나 보기를 바꾸는 변경은 `settle`을 거칩니다. `commit`이 거절하면 그 변경이 바꾸려던 것이 아닌 것을 내려놓고 다시 `commit`합니다. 계좌 변경에서 보기가 성립하지 않으면 전체 보기로 돌아가고, 계좌나 보기의 변경에서 선택을 더 고를 수 없으면 지웁니다. 바꾸려던 보기가 성립하지 않으면 오류입니다. 실패한 `commit`은 아무것도 바꾸지 않으므로 `Outcome`과 그림은 하나입니다. 무엇을 바꾸려던 변경인지는 `Asked`가 담습니다.
- TypeScript 엔진은 고를 수 없는 칸을 화면 모델에서 조용히 무시하고 엔진이 오류로 알립니다. 이 엔진은 모델을 만드는 `cube`가 오류를 냅니다. 고를 수 있는지를 정하는 곳이 모델 하나이기 때문입니다.
- JS에서의 오류는 두 엔진이 같습니다(#121). 고를 수 없는 칸은 `not_selectable`이고 칸의 `account`, 있으면 `product`, `metric`을 담습니다. 모양이 틀린 칸은 `key`가 `cell`, `expected`가 `CellRef`인 `invalid_argument`이고, `null`과 `undefined`는 선택을 지웁니다.
- 테스트는 `tests/selection.rs`가 고르기, 지우기, 거절, 계좌와 보기 변경 때 지워지는 경우와 남는 경우를, `tests/scene.rs`가 선택이 지워져도 그림이 한 번 넘어가는 것을 확인합니다.

## JS와 맞닿는 경계

JS를 아는 것은 `matrix-wasm`뿐입니다. 밖에서 들어온 값의 모양은 여기서 검사하고, 안쪽 crate는 타입이 정해진 값만 받습니다.

```ts
await init();
const matrix = createMatrix({ taxonomy, sources, rules: { 'isa.json': isa } }); // 파일을 JSON.parse한 값
const cell = matrix.cell({ date: '2026-01-01', account: 'general', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' });
const value = createView(matrix).display({ date: '2026-01-01', account: 'general', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' });

const engine = createEngine(matrix, { date: '2026-01-01' });
const stop = engine.subscribe((state) => render(state));
const attached = engine.attach(canvas);
if (!attached.ok) showTableOnly(attached.reason);
engine.dispose(); // 그리기만 뗌
engine.free();
```

이름과 인자는 각 기능 이슈에서 테스트와 함께 정합니다. 위는 모양만 보입니다.

### 받는 데이터

`createMatrix({ taxonomy, sources, rules })`는 TypeScript 엔진처럼 각 파일을 `JSON.parse`한 값을 받습니다(#204). `rules`는 이름을 키로 하는 객체이고 값은 규칙 파일 하나를 읽은 값입니다.

- #204 전에는 파일의 글자를 받았습니다. 두 엔진을 바꿔 끼울 수 있게 하려고 TypeScript 엔진과 같은 값을 받게 바꿨습니다.
- `matrix-wasm`이 받은 값을 `JSON.stringify`로 글자로 쓴 뒤 그 글자를 `matrix-query`에 넘깁니다. 그래서 안쪽 crate와 네이티브 테스트는 그대로 글자를 읽습니다. 값은 받을 때 글자로 복사되므로, 넘긴 뒤 JS에서 값을 바꿔도 엔진이 바뀌지 않습니다.
- `JSON.stringify`는 숫자를 그 크기대로 씁니다. 그래서 JS가 정확히 담지 못하는 정수는 그대로 `unsupported_number`로 알립니다.
- 객체가 아닌 값(글자, 배열 등)은 `malformed_file`입니다. 값은 이미 JSON이므로 `invalid_json`은 JS에서 닿지 않습니다. 선언에는 남겨 둡니다.

엔진은 스키마 검사를 다시 하지 않습니다. 다만 Rust는 받은 값을 타입이 있는 값으로 읽으므로, TypeScript 엔진의 `DataError` 네 가지(#98)에 아래가 더해집니다.

| `code` | 경우 | 더한 이유 |
|---|---|---|
| `invalid_json` | 글자가 JSON이 아님. JS에서는 닿지 않음(#204) | `matrix-query`가 글자를 읽기 때문 |
| `malformed_file` | TypeScript 엔진의 경우에 더해, 항목이 규칙의 타입으로 읽히지 않음. 엔진이 모르는 상태 이름 포함 | 안쪽에서 타입을 믿으려면 읽을 때 걸러야 함 |
| `unsupported_rate` | 비율이 엔진이 정확히 계산할 수 있는 자릿수나 크기를 넘음 | 아래 "소수" |

모든 문제를 한 번에 알린다는 규칙은 그대로입니다. 그래서 파일을 serde의 `Deserialize`로 한 번에 읽지 않고, JSON 값으로 읽은 뒤 항목마다 확인합니다. #98에서 정한 경우는 아래 "데이터를 합치는 방법"의 "쓸 수 없는 데이터"에 있습니다.

### TypeScript 엔진과 같은 공개 API

#204에서 두 엔진의 공개 API를 맞췄습니다. 쓰는 쪽이 진입점만 바꿔 두 엔진을 바꿔 끼울 수 있게 하려는 것입니다. 같아야 하는 것은 결과만이 아니라 부르는 방법입니다. 줄마다 정한 것은 아래와 같습니다.

| 줄 | 정한 것 |
|---|---|
| 만들기 | `createMatrix(dataset)`, `createEngine(matrix, { date })`, `createView(matrix)`. 생성자는 내보이지 않음 |
| 받는 데이터 | 파일을 `JSON.parse`한 값. 위 "받는 데이터" |
| 화면의 조회 | `display`, `displayTable`, `slice`, `situations`, `cube`는 `View`에 있음. `Matrix`에는 없음. `cube`는 큐브가 있는 진입점에만 있음 |
| 더한 조회 | `matrix.ruled`, `matrix.diffGrid`. `taxonomy`는 항목의 모든 키 |
| 오류 | `DataError`, `QueryError` class를 내보냄. `DataError`의 문제는 `origin`(`{ input: 'taxonomy' }`, `{ input: 'sources' }`, `{ input: 'rules', label }`)으로, 겹치는 ID는 `origins`로 곳을 알림 |
| 알림 | 상태 알림 함수가 던지면 상태를 바꾼 호출이 그 예외를 던짐. 아래 "엔진의 상태" |
| 없애기 | `dispose()`는 그리기만 떼고 엔진은 그대로 씀. `detach()`는 없음. 아래 "만들고 없애기" |

TypeScript 엔진의 `isPending`은 패키지의 진입점(`src/index.ts`)이 내보내지 않으므로 공개 API가 아니어서 더하지 않았습니다.

남긴 차이는 아래 하나의 표에 모읍니다. 이 표에 없는 차이는 고칠 일입니다. 두 엔진의 공개 이름과 그것이 메서드인지 getter인지는 `tests/parity/api.test.mjs`가 견주고, 이 표의 차이만 허용합니다(#228).

| 차이 | 남긴 까닭 |
|---|---|
| 쓰기 전에 `await init()`(또는 `initSync`)을 부름 | wasm 모듈을 받아 컴파일해야 함 |
| `free()`와 `[Symbol.dispose]()`가 있음 | wasm 메모리는 JS의 가비지 수집이 풀어 준다고 보장되지 않음. 아래 "만들고 없애기" |
| `engine.state`, `engine.cube`, `matrix.taxonomy`는 읽을 때마다 새 객체 | wasm 경계를 건너는 값은 복사본임 |
| 인자 검사가 더 엄격함. 틀린 타입은 `invalid_argument` | wasm-bindgen은 타입이 틀린 값을 막지 않으므로 경계에서 모두 검사함. 위 "질의". 예: `colors('blue')`는 `invalid_argument`이고 TypeScript 엔진은 `TypeError`를 던짐. `null`과 `undefined`는 두 엔진 모두 어두운 테마(#56) |
| `DataError`의 문제에 `invalid_json`, `unsupported_rate`, `unsupported_number`, `unsupported_rate_sum`이 더 있음 | 위 "받는 데이터"와 아래 "소수", "금액의 범위" |
| 오류 class가 진입점마다 따로 있음 | 두 진입점이 wasm 빌드를 따로 가짐. 아래 "오류" |
| `Engine`, `Matrix`, `View` class를 값으로 내보냄 | wasm-bindgen이 내보내는 class를 진입점에 둠. 선언의 생성자는 `private`이고, `new`로 만든 객체는 메서드를 부르면 `null pointer passed to rust`로 실패함. TypeScript 엔진은 이 이름을 타입으로만 내보냄. #228에서 찾음 |

### 질의

질의와 명령은 JS 객체 하나로 받습니다. 인자를 `&str`, `bool` 같은 Rust 값으로 하나씩 받지 않습니다.

- wasm-bindgen은 `&str` 인자에 문자열이 아닌 값이 와도 막지 않습니다. 숫자를 넘기면 `RuntimeError: memory access out of bounds`가 났습니다(아래 "확인한 사실"). TypeScript는 타입으로 막지만 JS에서 부르는 쪽은 막지 못합니다.
- 객체의 키를 `js_sys`로 하나씩 읽고, 타입이 틀린 키를 `QueryError`의 `invalid_argument`로 바꿉니다. 처음에는 `serde-wasm-bindgen`으로 읽으려 했으나 첫 틀린 키에서 멈추므로 바꿨습니다(#116, 아래 "wasm 패키지").

검사는 두 단계이고 단계마다 맡는 곳이 하나입니다.

1. **모양.** `matrix-wasm`이 객체인지, 키의 값이 맞는 타입인지 봅니다. 문제가 있으면 모두 모아 `invalid_argument`로 알리고 2단계는 하지 않습니다. 이 잘못은 Rust에서 부를 때는 생기지 않으므로 JS의 경계에 둡니다.
2. **뜻.** 타입이 정해진 질의를 받은 안쪽 crate가 없는 ID, 날짜, 상품의 유무 같은 잘못을 알립니다(#100).

모양의 문제가 있으면 뜻의 문제는 오지 않습니다. #121 전에는 TypeScript 엔진이 둘을 함께 담아 달랐고, #121에서 TypeScript 엔진도 이 규칙을 따르게 했습니다. QUERY.md는 오류의 모양을 엔진이 정하게 합니다.

### 돌려주는 값

- 결과의 타입은 안쪽 crate에 있고 `serde::Serialize`를 구현합니다. serde의 속성(`#[serde(tag = "status")]`, 없는 키는 쓰지 않음)으로 계약 사례의 키와 모양을 그대로 만듭니다.
- `matrix-wasm`은 그 값을 `serde_json`으로 글자로 쓰고 `JSON.parse`로 JS 객체로 바꿉니다(`src/js.rs`의 `to_js`). 네이티브 계약 테스트도 같은 `Serialize`를 `serde_json`으로 씁니다. 그래서 네이티브 계약 테스트가 통과하면 JS에서의 모양도 맞습니다. JS 테스트는 옮기는 길을 확인합니다.
- 처음에는 `serde-wasm-bindgen`의 JSON 호환 모드로 바꿨으나 #117에서 바꿨습니다. 그 방법은 키를 하나씩 대입하므로 `Object.prototype`에 상속된 setter가 불렸고, setter가 던진 것은 `Err`로 돌아오지 않고 wasm을 지나 바깥으로 나갔습니다. 알림을 보내는 중이면 다시는 알리지 않는 상태로 남았습니다. `JSON.parse`는 자기 속성을 정의하므로 JS를 부르지 않습니다. 오류의 `problems`도 같은 이유로 대입하지 않고 `defineProperty`로 둡니다.
- 바인딩에 결과 타입의 사본(DTO)을 두지 않습니다. 사본은 손으로 맞춰야 하는 목록이 됩니다.
- 돌려주는 값은 부를 때마다 새 JS 객체입니다. 바꿔도 엔진에 닿지 않습니다.

### TypeScript 타입

- 손으로 쓰지 않고 Rust 타입에서 만듭니다. 안쪽 crate가 `ts` feature에서만 `ts_rs::TS`를 derive합니다. `ts-rs`는 브라우저 crate에 의존하지 않으므로 안쪽 crate의 규칙이 그대로입니다.
- 만든 선언을 `matrix-wasm`의 파일 하나로 저장하고 커밋합니다. 같은 테스트가 커밋된 파일이 지금 만든 선언과 다르면 실패합니다.
- `matrix-wasm`이 그 파일을 `typescript_custom_section`으로 패키지의 `.d.ts`에 넣고, 메서드에는 `unchecked_param_type`과 `unchecked_return_type`으로 그 타입의 이름을 붙입니다. 공개 `.d.ts`에 `any`가 없습니다.
- 클래스와 메서드의 목록은 wasm-bindgen이 Rust의 `impl`에서 만듭니다. API의 목록은 Rust 코드 하나입니다.
- `ts-rs`는 `u64`를 `bigint`로 적습니다. 금액은 결과의 `value` 안에 기록된 그대로의 JSON 숫자로 있으므로 `JsonValue`의 `number`로 적히고, JS에서 숫자로 나갑니다. 값의 범위는 아래 "wasm 패키지"의 "금액의 범위"입니다.

### 오류

| 종류 | 언제 | JS에서 보이는 모양 |
|---|---|---|
| 쓸 수 없는 데이터 | `createMatrix(...)`가 합치거나 순서를 정할 수 없음 | 던지는 `DataError`. `problems`가 문제의 목록 |
| 부르는 쪽이 고칠 수 있는 잘못 | 틀린 모양, 날짜, 없는 ID, 고를 수 없는 칸, 큐브에 없는 단면 | 던지는 `QueryError`. `problems`가 문제의 목록 |
| 환경 | 3D를 쓸 수 없음 | `attach`가 `{ ok: false, reason }`을 돌려줌. 던지지 않음 |
| 엔진의 결함 | panic | `WebAssembly.RuntimeError`. 약속에 들지 않음 |

- 두 오류는 진짜 `Error`입니다. `instanceof Error`가 참이고 `stack`이 있습니다. wasm-bindgen이 내보인 Rust 구조체를 던지면 `instanceof`로 종류를 가릴 수 있지만 `Error`가 아니고 `stack`도 없었습니다(아래 "확인한 사실").
- #204부터 두 오류는 TypeScript 엔진처럼 진입점이 내보내는 class입니다. `error instanceof QueryError`로 가리고, `name`도 그대로 `DataError`, `QueryError`입니다. `message`는 문제의 `message`를 줄바꿈으로 이은 것입니다.
- class는 `crates/wasm/js/errors.js`에 있고 wasm-bindgen의 `module` 속성으로 가져옵니다. Rust가 그 생성자로 오류를 만듭니다. wasm-bindgen은 가져온 JS를 `snippets/`에 두지만 내보내지 않으므로, `scripts/build-package.mjs`가 진입점의 끝에 그 class를 다시 내보내는 줄을 붙입니다. 선언은 `types.d.ts`에 `Error`를 넓힌 class로 적습니다.
- 두 진입점(`.`과 `./query`)은 wasm 빌드를 따로 가지므로 class도 따로입니다. 한 진입점의 오류는 그 진입점의 class로 가립니다.
- `problems`는 대입하지 않고 `defineProperty`로 둡니다. 상속된 setter를 부르지 않으려는 것입니다(아래 "돌려주는 값").
- 3D를 쓸 수 없는 경우를 던지지 않는 이유는 TypeScript 엔진과 같습니다. 쓰는 쪽이 표만 보이는 화면으로 넘어가야 하므로 흐름을 끊지 않습니다.

### panic

- 테스트가 아닌 코드에서는 모든 crate가 panic하지 않습니다. JS에서 닿는 입력에는 모두 오류를 돌려주는 길이 있습니다. 틀린 값, 틀린 타입, 없는 ID, 다시 들어오는 호출, 붙이지 않은 엔진이 여기에 듭니다.
- workspace의 clippy 설정이 `unwrap_used`, `expect_used`, `panic`, `indexing_slicing`, `unreachable`, `todo`, `unimplemented`를 금합니다. 테스트에서는 `unwrap`, `expect`, 색인을 허용합니다.
- 그래도 panic이 나면 wasm이 멈추고 JS에는 `RuntimeError: unreachable`이 보입니다. 그 뒤로 그 객체는 쓸 수 없습니다. panic 뒤에 같은 객체의 `free()`가 "빌린 값"이라며 실패했습니다(아래 "확인한 사실"). 복구하려 하지 않고, 쓰는 쪽은 엔진을 새로 만들어야 한다고 문서에 적습니다.
- 개발 빌드에서만 panic의 메시지를 콘솔에 보이게 합니다. 배포 빌드에는 넣지 않습니다. #116의 `scripts/build-package.mjs`는 배포 빌드만 만들고, 개발 빌드와 panic 메시지는 아직 없습니다.

### 만들고 없애기

- 순서는 `init()` → `createMatrix(...)` → `createEngine(matrix, { date })` → `attach(canvas)`(몇 번이든, `dispose()` 뒤에도) → `dispose()` → `free()`입니다. `init()` 말고는 모두 동기입니다.
- `Engine`은 `Matrix`를 `Rc`로 함께 가집니다. JS에서 `Matrix`를 먼저 없애도 엔진은 그대로 씁니다.
- `dispose()`는 TypeScript 엔진처럼 그리기만 뗍니다(#204). 붙은 `Scene`을 버리고, `Scene`의 `Drop`이 GPU 자원과 canvas의 이벤트 처리를 풉니다. 엔진의 상태와 듣는 쪽은 그대로이고 다시 `attach`할 수 있습니다. 여러 번 불러도 같습니다. 엔진 자체는 wasm-bindgen의 `free()`가 풉니다.
- canvas의 이벤트 처리와 `Scene`이 엔진을 부르는 길은 `Weak`로 엔진을 가리킵니다. 서로를 붙잡아 풀리지 않는 고리를 만들지 않습니다.
- wasm-bindgen이 만드는 `free()`와 `[Symbol.dispose]()`는 그대로 남습니다. 다 쓴 엔진은 `dispose()`로 그리기를 떼고 `free()`로 풉니다. wasm-bindgen 0.2.130은 `--weak-refs` 없이도 `FinalizationRegistry`를 씁니다([RUST_PACKAGE.md](RUST_PACKAGE.md)). 그래서 닿을 수 없게 된 객체를 JS의 가비지 수집이 풀 수도 있지만, 기대지 않습니다. JS 명세는 `FinalizationRegistry`의 콜백이 불린다고 보장하지 않습니다. 듣는 쪽이 엔진을 붙잡고 있으면 엔진은 닿을 수 있는 채로 남아 풀리지 않습니다. 그래서 쓰는 쪽은 듣는 쪽을 등록했거나 canvas를 붙였는지와 상관없이 다 쓴 엔진에 `free()`를 불러야 합니다.
- 페이지에 있는 canvas에 붙은 엔진은 `dispose()`나 `free()`를 부를 때까지 가비지 수집이 풀지 않습니다(#252). `createEngine`이 엔진의 JS 객체를 `WeakRef`로 알아 두고, `attach`가 성공하면 그 객체를 강하게 붙잡고, `dispose()`가 놓습니다. 다시 `attach`하면 먼저 `dispose()`하므로 붙잡음은 하나뿐입니다. `free()`는 Rust의 엔진과 함께 붙잡음을 버립니다.
- canvas가 페이지에서 빠지면 붙잡음을 놓고, 돌아오면 다시 붙잡습니다(#252). `matrix-render`의 `attach`가 받는 `Placed`에 크기 감시의 콜백마다 canvas의 `isConnected`를 알립니다. 브라우저는 canvas를 빼면 크기 0으로, 다시 넣으면 그 크기로 콜백을 부릅니다. 숨긴 canvas는 크기가 0이어도 `isConnected`가 참이라 붙잡은 채입니다. SPA의 화면 바꾸기나 HMR로 `dispose()` 없이 빠진 엔진이 페이지를 닫을 때까지 남지 않게 하려는 것입니다. `SceneEvent`는 포인터의 일이므로 여기에 넣지 않았습니다.
- 이것이 없으면 쓰는 쪽이 엔진을 함수 안의 지역 변수로만 둘 때, 또는 모듈 맨 위의 변수에 두었어도 어느 closure도 그 변수를 쓰지 않을 때 가비지 수집이 엔진을 풉니다. 그러면 `Scene`의 `Drop`이 canvas의 크기 감시와 이벤트 처리를 떼어 그리기가 오류 없이 멈춥니다. canvas의 이벤트 처리는 Rust의 closure만 가리키고 JS의 엔진 객체를 붙잡지 않기 때문입니다.
- 붙잡는 동안은 Rust가 JS의 엔진 객체를 붙잡고 그 객체가 Rust의 엔진을 가지는 고리입니다. 위의 `Weak`와 달리 일부러 만든 고리이고, `dispose()`와 `free()`가 끊습니다. `engines/rust/test/attached.test.mjs`가 붙은 엔진이 가비지 수집 뒤에도 canvas의 크기를 맞추는 것과, `dispose()`, `free()`, WebGL2가 없는 canvas로 다시 붙인 뒤에는 풀리는 것을 확인합니다.
- `WeakRef`가 없는 브라우저에서는 붙잡지 않습니다. `WeakRef`는 `FinalizationRegistry`와 함께 ES2021에 들어왔으므로, 그런 브라우저에는 엔진을 푸는 가비지 수집도 없습니다. 그대로 만들고 붙입니다.

### 조회만 쓰는 빌드

`matrix-wasm`에 기본으로 켜진 feature `cube`를 둡니다. `cube`가 `matrix-engine`, `matrix-render`, `web-sys`와 `Engine` 클래스를 켭니다. 끄고 빌드하면 `Matrix`와 오류만 있는 wasm이 나옵니다. 3D 없이 표만 보이는 쪽이 렌더러를 받지 않게 하려는 것입니다. 2D 표에 필요한 값(값 하나, 표의 각주 번호, 단면의 값, 상황의 목록)은 `Matrix`의 메서드이고 두 빌드에 모두 있습니다. 그래서 `matrix-view`는 #121부터 `cube`와 상관없이 늘 들어갑니다.

- `cube`는 엔진의 바인딩을 처음 만든 #117에서 생겼습니다. #125부터 `matrix-engine`, `matrix-render`, `web-sys`와 `Engine` 클래스를 켭니다. `pnpm test`가 두 빌드를 모두 빌드하고 테스트합니다.
- 두 빌드를 한 패키지의 두 진입점(`.`과 `./query`)으로 담습니다([RUST_PACKAGE.md](RUST_PACKAGE.md) "조회만 쓰는 진입점").

## 데이터를 합치는 방법

이슈 [#97](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/97)에서 만들었습니다. 코드는 `matrix-query`의 `src/dataset.rs`와 `src/taxonomy.rs`에 있습니다.

```rust
let matrix = Matrix::new(&DatasetText {
    taxonomy: &taxonomy_text,
    sources: &sources_text,
    rules: vec![("isa.json", &isa_text), ("fees.json", &fees_text)],
})?;
matrix.taxonomy().accounts(); // 분류 파일의 순서
matrix.rule(id);              // 기록된 규칙
matrix.source(id);            // 기록된 출처
```

- `Matrix::new`는 파일의 글자를 받습니다. `rules`는 부르는 쪽이 고른 이름(보통 파일 이름)과 그 파일의 글자의 짝입니다. 이름은 오류를 알릴 때만 씁니다. JS에서는 `matrix-wasm`이 받은 값을 글자로 써서 넘깁니다(#204, 위 "받는 데이터").
- 규칙과 출처는 ID로 색인합니다. 같은 ID가 두 번 나오면 파일을 가로질러도 `DataError`입니다. 어느 쪽을 쓸지 고르지 않으므로 규칙 파일을 넘기는 순서는 결과를 바꾸지 않습니다. 문제 목록의 순서도 넘기는 순서와 상관없이 같습니다.
- `taxonomy()`는 계좌, 상품, 항목, 세목을 분류 파일에 적힌 순서로 돌려줍니다. 이 순서가 축의 순서입니다. `id`와 `name`을 읽고, 항목(`Metric`)은 `scope`(`Scope::Combination`, `Scope::Account`)도 읽습니다. 항목마다 기록된 값도 가지며 직렬화하면 그 값이 나옵니다(#204).
- `rule(id)`와 `source(id)`는 파일에 기록된 그대로의 JSON 값(`serde_json::Value`)을 돌려줍니다. 없는 ID는 QUERY.md의 잘못된 입력이므로 `kind`가 `rule`이나 `source`인 `UnknownId`의 `QueryError`입니다. 규칙이 정부안인지 묻는 `pending(id)`도 없는 ID에 같은 오류를 돌려줍니다. #100에서는 `None`이었고, 이 둘을 JS에 내보인 #120에서 `Result`로 바꿨습니다. 없는 ID를 판단하는 곳을 조회 하나로 두려는 것입니다.
- 규칙은 합칠 때 칸 조회가 읽는 타입(`src/rule.rs`의 `Rule`)으로 읽고, 기록된 값도 함께 가집니다. #97에서는 미뤘고 칸 조회(#99)에서 더했습니다.
- 안에 무엇을 어떻게 저장하는지는 밖에 보이지 않습니다. 부르는 쪽은 위 메서드로 묻기만 합니다.
- 합칠 수 없는 데이터는 `DataError`로 돌려줍니다. 아래 "쓸 수 없는 데이터"입니다.

### 쓸 수 없는 데이터

이슈 [#98](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/98)에서 정했습니다. 코드는 `matrix-query`의 `src/error.rs`와 `src/dataset.rs`에 있습니다.

`Matrix::new`는 데이터를 합칠 수 없거나 순서를 정할 수 없을 때 `DataError` 하나를 돌려줍니다. `problems()`는 찾은 문제를 모두 담고 비어 있는 일은 없습니다. 문제는 `DataProblem` 열거형이고, 입력의 이름은 `taxonomy`, `sources`, 또는 부르는 쪽이 고른 규칙 파일의 이름입니다.

| `DataProblem` | 경우 | 담는 것 |
|---|---|---|
| `InvalidJson` | 글자가 JSON이 아님 | `Origin`, 파서의 메시지 |
| `UnsupportedVersion` | 파일의 `schema_version`이 1이 아님. JSON의 수로 읽어 1이면 1로 봄. `1.0`, `1e0`, 부동소수로 1로 반올림되는 `1.0000000000000001`이 여기에 들고, `JSON.parse`를 쓰는 TypeScript 엔진과 데이터 검사(ajv의 `const: 1`)도 같게 봄. 목록은 보지 않음 | `Origin` |
| `MalformedFile` | 파일이 객체가 아님(`Place::File`). 목록이 없거나 배열이 아님(`Place::List`). 항목이 객체가 아니거나 꼭 필요한 필드를 그 타입으로 읽을 수 없음(`Place::Item`, 목록마다 처음 하나만) | `Origin`, 자리 |
| `DuplicateId` | 한 종류(`IdKind`) 안에서 ID가 겹침. 규칙은 파일을 가로질러 봄 | 종류, ID, 그 ID가 나온 `Origin`을 나온 만큼 |
| `UnknownComponent` | 규칙이 분류에 없는 세목을 씀. `component`가 문자열이 아니면(숫자, `null`) 그 값의 JSON 글자를 세목으로 적음. `component`가 없는 규칙은 보지 않음 | `Origin`, 규칙 ID, 세목 |
| `UnsupportedRate` | 비율이 소수점 아래 15자리를 넘거나, `u128`에 담기지 않거나, 스키마가 적는 비율의 글자가 아님. 아래 "소수"(#104) | `Origin`, 규칙 ID |
| `UnsupportedRateSum` | 한 칸(계좌, 상품, 항목)에 답할 수 있는 규칙의 비율을 날짜와 플래그를 가리지 않고 모두 더하면 1000을 넘음. 계좌 단위 항목은 상품이 `None`. 혼자서 `UnsupportedRate`인 비율은 더하지 않음. 한 규칙에 두 번 적은 계좌와 상품, 여러 파일에 겹친 규칙 ID는 한 번만 셈. 아래 "소수"(#104) | 계좌, 상품, 항목 |

- 꼭 필요한 필드는 출처의 `id`, 분류 항목의 `id`와 `name`, 분류의 항목(`metrics`)에서는 `combination`이나 `account`인 `scope`, 규칙에서 칸 조회가 읽는 필드입니다. 규칙은 문자열 `id`, `metric`, `state`, `effective_from`, `legal_status`, `review_status`, 문자열 배열 `accounts`, 있으면 문자열 배열인 `products`와 `conditions`, 없거나 `null`이거나 문자열인 `effective_to`이고, `state`가 `value`이면 `null`이 아닌 `value`가 있어야 합니다. TypeScript 엔진은 `id`만 봅니다. Rust 엔진은 읽은 타입을 안쪽에서 믿으므로 읽을 때 거릅니다. 스키마를 통과한 데이터는 모두 읽힙니다.
- 문제의 순서는 분류, 출처, 이름순(이름이 같으면 글자순)의 규칙 파일에서 나온 파일의 문제, 그다음 겹치는 ID(계좌, 상품, 항목, 세목, 출처, 규칙의 차례, 한 종류 안에서는 ID순), 그다음 분류에 없는 세목(규칙 ID순, TypeScript 엔진과 같음), 그다음 계산할 수 없는 비율(규칙 ID순), 그다음 비율의 합이 넘는 칸(계좌, 상품, 항목의 ID순, 상품이 없는 칸이 먼저)입니다. 규칙 파일을 넘기는 순서와 상관없이 같습니다.
- 문제가 있는 파일은 그 뒤의 검사에 아무것도 내지 않습니다. 그 파일의 ID는 겹침을 셀 때 빠지고, 분류를 읽지 못하면 세목은 견주지 않습니다. 그래서 한 파일의 문제 때문에 엉뚱한 두 번째 문제가 따라 생기지 않습니다. 읽을 수 있는 파일끼리의 겹침은 다른 파일의 문제와 함께 알립니다.
- 나머지는 스키마와 `tools/check-dataset.mjs`가 이미 검사합니다. 엔진이 되풀이하면 두 곳의 규칙이 어긋납니다.
- `DataError`는 `std::error::Error`이고, 문제마다 `입력: 내용` 한 줄로 보입니다. 겹치는 ID는 그 ID가 나온 입력들을 쉼표로 이어 앞에 둡니다(`a.json, b.json: rule id shared appears more than once`). JS에서의 모양은 아래 "wasm 패키지"의 "오류"입니다.

`Matrix::new`가 돌아오면 아래가 참입니다.

- 모든 파일의 `schema_version`이 1입니다.
- 규칙과 출처의 항목은 문자열 `id`를, 분류의 항목은 문자열 `id`와 `name`을 가집니다.
- 한 종류 안에서 ID가 겹치지 않습니다.
- `component`가 있는 규칙은 분류에 있는 세목을 문자열로 가리킵니다. `component`가 없는 규칙도 있습니다.
- 비율은 모두 `Decimal`로 읽히고 소수점 아래 15자리 이하이며, 한 칸에 답할 수 있는 비율을 모두 더해도 1000 이하입니다.

규칙의 계좌, 상품, 항목, 출처 참조가 실제로 있는지는 확인하지 않습니다. `tools/check-dataset.mjs`의 몫입니다.

## 칸 조회

이슈 [#99](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/99)에서 만들고 [#100](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/100)에서 잘못된 입력을 더했습니다. 규칙은 [QUERY.md](../data/QUERY.md)가 정하고, 코드는 `matrix-query`의 `src/cell.rs`, `src/day.rs`, `src/rule.rs`에 있습니다.

```rust
let result = matrix.cell(&CellQuery {
    date: "2026-01-01",
    account: "general",
    product: Some("kr_stock_kospi"),
    metric: "sell_transaction_tax",
    include_pending: false,
    include_unverified: false,
})?;
```

- `cell`은 `Result<CellResult, QueryError>`를 돌려줍니다. QUERY.md의 "잘못된 입력"은 조회하지 않고 `QueryError`로 알립니다. 아래 "잘못된 입력"입니다.
- 결과 `CellResult`는 `Resolved { entries }`, `Unknown`, `Ineligible { eligibility_rule }` 가운데 하나입니다. `Unknown`과 `Ineligible`의 `entries`는 길이 0인 배열의 타입이라 비어 있지 않을 수 없습니다.
- `CellResult`와 `Entry`는 `serde::Serialize`로 계약 사례와 같은 키를 냅니다. 건에는 `rule_id`와 `state`가 늘 있고, `component`, `conditions`, `value`는 규칙에 있을 때만 있습니다. 네이티브 계약 테스트가 이 직렬화를 `tests/contract/cases.json`의 기대 결과와 견줍니다.
- 규칙의 결과는 `Outcome`입니다. `state`가 `value`이면 값을 반드시 가지므로, 값 없는 `value`는 합칠 때 걸러집니다.
- 정부안(`proposed`, `passed`)인지는 규칙을 읽을 때 `is_pending` 한 곳에서 정합니다. 고를 때와 나열할 때 같은 판정을 씁니다.
- 규칙의 날짜는 스키마가 `YYYY-MM-DD`로 검사하고, 조회의 날짜는 검사를 통과한 `Day`만 고르기에 닿습니다. 그래서 둘을 글자의 순서로 견줍니다.
- 거래 가능 여부의 규칙도 다른 규칙과 같은 순서(대상, 기간, 법적 상태, 검토 상태)로 고릅니다. 그래서 `include_pending`을 켜면 정부안의 `ineligible`이 칸을 거래 불가로 만들고, 현재 규칙의 건은 나오지 않습니다. QUERY.md의 "거래 불가"가 "위 순서로 먼저 고릅니다"라고 정하고, 계약 사례 `display_ineligible_by_a_proposed_rule_is_pending`과 CELL_VALUE.md 계산 순서 1이 이 경우를 정부안의 거래 불가로 보이게 합니다. 두 엔진이 같습니다.
- 규칙은 합칠 때 나열 순서로 한 번 정렬해 둡니다. 고르기는 이 순서를 그대로 지키므로 조회마다 다시 정렬하지 않고, 거래 불가의 근거도 이 순서의 첫 규칙입니다.
- `eligibility` 항목과 `ineligible` 상태는 조회 규칙이 직접 이름을 부르는 값이라 소스에 적습니다. REPOSITORY.md 규칙 5의 예외입니다.

### 잘못된 입력

이슈 [#100](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/100)에서 정했습니다. 코드는 `matrix-query`의 `src/error.rs`, `src/cell.rs`, `src/day.rs`에 있습니다.

`QueryError` 하나가 찾은 문제를 모두 담습니다. `problems()`는 비어 있는 일이 없습니다. 문제는 `QueryProblem` 열거형입니다. 계약 사례가 없으므로 `tests/query_error.rs`가 확인합니다.

| `QueryProblem` | 경우 | 담는 것 |
|---|---|---|
| `InvalidDate` | 날짜가 실제 달력에 있는 `YYYY-MM-DD`가 아님. 윤년을 따짐. 숫자는 ASCII만 | 날짜의 키(`DateKey`), 받은 날짜 |
| `UnknownId` | 분류에 없는 계좌, 항목, 상품 | 종류(`IdKind`), ID |
| `ProductNotAllowed` | `scope`가 `account`인 항목에 `product`를 줌 | 항목, 상품 |
| `ProductRequired` | `scope`가 `combination`인 항목에 `product`를 주지 않음 | 항목 |

- 문제의 순서는 날짜, 계좌, 항목, 상품입니다. TypeScript 엔진과 같습니다.
- `DateKey`는 `Date`, `From`, `To`입니다. 어느 키의 날짜가 틀렸는지 문제와 글에 적습니다.
- 항목이 없으면 상품이 항목에 맞는지는 따지지 않고, 준 상품이 있는지만 따집니다.
- 계좌 단위 항목에 상품을 주면 `ProductNotAllowed`만 알리고, 그 상품이 있는지는 따지지 않습니다.
- 고르기(`select`)는 `ValidCell`만 받으므로 검사를 거치지 않은 질의가 닿을 수 없습니다. `ValidCell`은 검사를 거친 `Day`와 `Target`으로만 만듭니다. `Day`는 `Day::parse`와 `Day::check`가, 계좌와 상품과 항목을 담은 `Target`은 `Target::check`가 만듭니다. 칸 조회와 두 날짜 비교가 이 두 검사를 함께 씁니다.
- `QueryError`는 `std::error::Error`이고, 문제마다 한 줄로 보입니다. 글은 TypeScript 엔진의 `message`와 같습니다. 따옴표 안의 값은 `JSON.stringify`처럼 JSON 문자열로 적습니다. JS에서의 모양은 아래 "wasm 패키지"의 "오류"입니다.
- 규칙의 계좌와 상품은 검사하지 않습니다. 데이터의 참조가 있는지는 `tools/check-dataset.mjs`의 몫입니다.

## 두 날짜 비교

이슈 [#101](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/101)에서 만들었습니다. 규칙은 [QUERY.md](../data/QUERY.md)의 "두 날짜 비교"가 정하고, 코드는 `matrix-query`의 `src/diff.rs`에 있습니다.

```rust
let result = matrix.diff(&DiffQuery {
    from: "2025-12-31",
    to: "2026-01-01",
    account: "general",
    product: Some("kr_stock_kospi"),
    metric: "sell_transaction_tax",
    include_pending: false,
    include_unverified: false,
})?;
```

- `diff`는 `Result<DiffResult, QueryError>`를 돌려줍니다. 문제의 순서는 `from`, `to`, 계좌, 항목, 상품입니다. TypeScript 엔진과 같습니다. `from`이 `to`보다 늦거나 같아도 오류가 아닙니다.
- 두 날짜를 칸 조회와 같은 `select`로 고릅니다. `select`는 고른 규칙마다 합친 규칙 목록에서의 자리를 함께 돌려줍니다. 규칙은 합칠 때 나열 순서로 정렬되어 있으므로, 변화의 순서는 이 자리로 정합니다. 나열 순서를 다시 만들지 않습니다.
- 변화의 종류 `Kind`는 `Added { to }`, `Removed { from }`, `StateChanged { from, to }`, `ValueChanged { from, to }`입니다. 종류마다 있는 쪽만 가집니다.
- `DiffResult`는 `serde::Serialize`로 계약 사례와 같은 키를 냅니다. 네이티브 계약 테스트가 `cases.json`의 `diff` 사례와 견줍니다.
- 값의 글자는 그대로 견주고 숫자는 값으로 견줍니다. `serde_json`은 `1000`과 `1000.0`을 다른 값으로 봅니다. JS에서는 같은 수라 스키마 검사를 함께 통과하므로, 금액과 기간이 이렇게 적혀도 변화로 보지 않습니다.

## 전체와 단면 조회

이슈 [#102](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/102)에서 만들었습니다. 코드는 `matrix-query`의 `src/grid.rs`에 있습니다. 키, 기본 계좌 선택, 결과의 모양과 순서, 단면의 규칙은 TypeScript 엔진의 `grid`와 같습니다([TYPESCRIPT_ENGINE.md](TYPESCRIPT_ENGINE.md)의 "전체와 단면 조회").

```rust
let result = matrix.grid(&GridQuery {
    date: "2026-01-01",
    accounts: Some(&["general"]),
    slice: Some(GridSlice::Product("kr_stock_kospi")),
    include_pending: false,
    include_unverified: false,
})?;
```

- `grid`는 `Result<GridResult<CellResult>, QueryError>`를, `diff_grid`는 `Result<GridResult<DiffResult>, QueryError>`를 돌려줍니다(#204). `diff_grid`는 TypeScript 엔진의 `diffGrid`처럼 `date` 대신 `from`, `to`를 받고, 계좌를 주지 않으면 두 날짜 가운데 한쪽에라도 걸리는 규칙이 있는 계좌를 넣으며, 칸마다 `diff`의 답을 줍니다. 두 조회는 계좌를 고르고 칸을 늘어놓는 일을 함께 씁니다. `GridResult`는 `serde::Serialize`로 `accounts`, `combination`, `account`를 냅니다. 직렬화하지 않고 같은 이름의 메서드로도 읽습니다. 칸은 `CombinationCell`과 `AccountCell`이고, 좌표와 `result`를 메서드로 읽습니다.
- 단면은 `GridSlice::Account`, `GridSlice::Product`, `GridSlice::Metric` 가운데 하나이고 ID를 하나 가집니다. 축 없는 ID나 ID 없는 축을 적을 수 없습니다.
- 칸마다 칸 조회와 같은 `select`와 `resolve`를 부릅니다. 계좌, 상품, 항목은 분류에서 나열하므로 칸마다 다시 검사하지 않습니다. `Target::combination`과 `Target::account`가 분류의 항목으로 `Target`을 만듭니다. 항목의 `scope`가 맞지 않으면 `None`이라, 상품이 있는지와 항목의 단위가 어긋난 `Target`이 생기지 않습니다.
- 기본 계좌 선택은 조회일에 기간이 맞고 정부안이 아닌 규칙을 가진 계좌입니다. 계좌 ID를 소스에 적지 않습니다.
- 잘못된 입력은 `QueryError`입니다. 문제의 순서는 날짜, 단면, 계좌입니다. 없는 단면 ID는 그 축의 `UnknownId`이고, 넣을 계좌에서 같은 ID는 한 번만 알립니다. TypeScript 엔진과 같습니다.
- `tests/grid.rs`가 고정된 데이터와 실제 데이터에서 전체와 세 가지 단면의 모든 칸을 칸 조회의 결과와 견줍니다. 기본 계좌 선택의 기대값은 규칙 파일에서 구합니다.

## 항목 자신의 규칙

이슈 [#103](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/103)에서 만들었습니다. 큐브와 표에 남길 항목을 정합니다([DISPLAY.md](../view/DISPLAY.md)의 "표의 모양"). 코드는 `matrix-query`에 있습니다. 판단이 규칙만 보므로 조회 crate에 둡니다. 아직 부르는 곳은 없습니다. 단면의 값(#109)과 화면 모델(#110)이 이것을 불러, 큐브, 표, 고를 수 있는 단면의 목록이 같은 판단 하나를 쓰게 합니다.

```rust
let ruled = matrix.ruled(&cell_query)?;
let metrics = matrix.ruled_metrics(&RuledMetricsQuery {
    date: "2026-01-01",
    accounts: None,
    include_pending: false,
    include_unverified: false,
})?;
```

- `ruled`는 `cell`과 같은 인자를 받고 같은 `QueryError`를 돌려줍니다. `cell`처럼 규칙을 고르되 `eligibility`의 불가를 먼저 보지 않습니다. 조회한 항목의 규칙이 하나라도 남으면 `true`입니다. TypeScript 엔진의 `ruled`와 같습니다.
- `ruled_metrics`는 넣은 계좌의 칸 가운데 `ruled`가 `true`인 칸이 하나라도 있는 항목을 분류의 순서로 돌려줍니다. 계좌 단위 항목도 함께 옵니다. 그래서 거래할 수 없는 조합에 가린 규칙이 있는 항목은 남고, 물려받은 불가만 있는 항목은 빠집니다. `eligibility` 자신의 불가는 그 항목의 규칙이므로 남습니다.
- `RuledMetricsQuery`에는 단면이 없습니다. 항목이 남는지는 넣은 계좌의 모든 상품을 보고 정하므로, 단면이 이 판단을 바꾸지 못하게 타입에서 뺐습니다. 계좌를 고르는 규칙과 오류는 `grid`와 같고, 두 조회가 같은 함수를 씁니다.
- TypeScript 엔진은 화면 쪽(`ruledMetrics`)에서 격자의 칸 상태를 보고 `resolved`가 아닌 칸에만 `ruled`를 묻습니다. Rust는 판단을 조회 안에 두므로 칸마다 바로 규칙을 봅니다. `resolved`인 칸은 자신의 규칙이 있는 칸이고 `unknown`인 칸은 없는 칸이라 결과는 같습니다.
- `cell`, `grid`, `diff`의 결과는 바뀌지 않습니다. 두 조회는 계약 사례에 없습니다.
- `tests/ruled.rs`가 고정된 데이터에 규칙을 넣어 경우마다 확인하고, 실제 데이터에서 남는 항목을 규칙 파일에서 구한 기대값과 견줍니다. 빠지는 항목이 있다는 단언은 두지 않습니다. 데이터가 모든 항목의 규칙을 갖추면 엔진이 그대로여도 실패하기 때문입니다.

## 값 하나

이슈 [#105](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/105)에서 만들고 [#106](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/106)에서 비율이 없는 칸을, [#107](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/107)에서 비율을 더했습니다. 규칙은 [CELL_VALUE.md](../view/CELL_VALUE.md)가 정하고, 코드는 `matrix-view`의 `src/cell_value.rs`, `src/item.rs`, `src/footnote.rs`, `src/situation.rs`, `src/text.rs`에 있습니다.

```rust
let situation = Situation::parse("pension_over_threshold_separate")?;
let value = cell_value(&matrix, &cell_query, Some(situation))?;
Situation::selectable(); // 화면에서 고를 수 있는 상황
```

- `situation`은 문자열이 아니라 `Situation`으로 받습니다. 고를 수 없는 상황은 `Situation::parse`가 `UnselectableSituation`으로 알리므로, 계산에는 고를 수 있는 상황만 닿습니다. 데이터의 `situation`에 있어도 화면에서 고를 수 없는 값(`non_annuity_withdrawal`)은 같은 오류입니다. 칸 조회의 잘못된 입력은 그대로 `QueryError`입니다. JS에서는 고를 수 없는 상황이 `key`가 `situation`, `expected`가 `SelectableSituation`인 `invalid_argument`이고, 아래 "질의의 모양"의 규칙대로 칸 조회의 문제를 가립니다(#121).
- 결과 `CellValue`는 `Blank`와 `Shown` 가운데 하나입니다. 각주와 `pending`은 `Shown`에만 있으므로 빈칸에 붙을 수 없습니다. `kind()`, `text()`, `footnotes()`, `pending()`으로 읽고, `serde::Serialize`로 계약 사례와 같은 키를 냅니다. 없는 키는 적지 않습니다.
- `cell_value`는 `Result<CellValue, QueryError>`를 돌려줍니다. 모든 칸이 값 하나를 가집니다. `tests/dataset.rs`가 실제 데이터의 모든 칸을 규칙이 시작하거나 끝나는 날마다, 상황과 정부안 포함 여부를 바꿔 가며 조회합니다. 빈칸은 칸 조회만 읽어 1번부터 5번까지 남는 건이 모두 미확인인 칸이어야 하고, 나머지 칸은 글자가 있어야 합니다.
- 8번에서 칸에 보이는 것은 `Kind`입니다. 상태는 `Kind::State(ShownState)`로 담고, 상태의 `kind`와 한 마디는 `ShownState`의 `match` 한 곳에서 정합니다. 상태를 더하면 그곳을 고치기 전에는 컴파일되지 않습니다. 1번의 거래 불가도 `ShownState::Ineligible`을 씁니다.
- 기준의 세 종류는 `Base::role`이 `BaseRole::Amount`, `Stacked`, `OtherTax`로 정합니다. `match`라서 기준을 더하면 종류를 정하기 전에는 컴파일되지 않습니다. `tests/base.rs`가 세 종류를 합친 목록이 스키마의 `base` 목록과 같은지, 기준마다 그 종류대로 계산되는지 확인합니다.
- 7번의 묶음마다의 가장 작은 값과 큰 값은 `Decimal`의 크기 비교(`Ord`)로 고릅니다. 비교는 넘치지 않습니다. 더하기와 곱하기가 `None`이면 테스트 빌드에서는 `debug_assert!`로 멈추고, 배포 빌드에서는 칸이 빈칸입니다. `Matrix::new`가 받은 데이터에서는 일어나지 않고(아래 "소수"), 한도를 바꿔 이것이 깨지면 테스트가 알아야 하며, 배포에서는 틀린 숫자를 보이는 것보다 빈칸이 낫기 때문입니다. 크기 비교는 두 값이 `u128`에 담기면 정수로 견주고, 아니면 자릿수를 글자로 견줍니다.
- 계산에 쓴 건은 포인터로 가립니다(`std::ptr::eq`). 같은 값의 건이 둘이어도 각주로 갈 건을 하나씩 구분하기 위해서입니다.
- 건의 규칙의 `situation`은 `Matrix::rule`로 읽습니다. 정부안인지는 `Matrix::pending(id)`로 묻습니다. 칸 조회가 고를 때 쓰는 `is_pending` 판정 그대로라, 고르기와 `pending` 표시가 어긋나지 않습니다.
- 건은 읽을 때 `Item`으로 바꿉니다. 스키마가 허락하지 않는 상태나 값은 미확인으로 읽어 5번에서 뺍니다. 스키마를 통과한 데이터에서는 일어나지 않습니다.
- 외국 세금의 세목(`foreign_withholding_tax`, `foreign_tax_credit`), 기준의 ID와 말과 종류, 상태의 한 마디, 고를 수 있는 상황은 CELL_VALUE.md가 이름을 부르는 값이라 소스에 적습니다. REPOSITORY.md 규칙 5가 막는 것은 `data/`의 경로와 계좌, 상품의 ID이므로 규칙 5의 예외도 아닙니다. 계좌와 상품의 ID는 적지 않습니다.
- `tests/contract.rs`가 `display` 계약 사례를 거르지 않고 모두 돌립니다.

## 표의 각주 번호

이슈 [#108](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/108)에서 만들었습니다. 규칙은 [CELL_VALUE.md](../view/CELL_VALUE.md)의 "표의 각주 번호"가 정하고, 코드는 `matrix-view`의 `src/table.rs`에 있습니다.

```rust
let numbered = table(&matrix, &TableQuery {
    date: "2026-01-01",
    situation: None,
    include_pending: false,
    include_unverified: false,
    cells: &[TableCell { account: "account_a", product: Some("product_a"), metric: "metric_a" }],
})?;
numbered.cells()[0].marks(); // 그 칸의 각주 번호
numbered.footnotes();        // 번호 순서의 문장
```

- 칸의 값은 `cell_value`를 그대로 부릅니다. 표는 각주 문장에 번호를 매기기만 합니다.
- 칸의 목록은 읽는 순서(왼쪽에서 오른쪽, 위에서 아래)로 받습니다. 단면에서 이 목록을 만드는 일은 #109입니다.
- 결과 `Table`은 `cells()`와 `footnotes()`를 가집니다. 칸마다의 `MarkedCell`은 `value()`(값 하나)와 `marks()`(1부터의 번호)를 가집니다. `serde::Serialize`로 계약 사례와 같은 키를 냅니다. 칸에는 `kind`, `text`가 늘 있고 `pending`과 `marks`는 있을 때만 있습니다. 문장은 `footnotes`에 한 번만 있으므로 칸에는 적지 않습니다.
- 칸 하나라도 잘못된 입력이면 표를 만들지 않고, 잘못된 첫 칸의 `QueryError`를 그대로 돌려줍니다. 뒤의 칸은 조회하지 않습니다. `situation`은 `Situation`으로 받으므로 고를 수 없는 상황은 여기에 닿지 않습니다.
- `tests/contract.rs`가 `display_table` 계약 사례를 모두 돌립니다.

## 단면의 값

이슈 [#109](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/109)에서 만들었습니다. 단면 하나의 값을 HTML 표를 만들 수 있는 모양으로 돌려줍니다. 화면 모델을 거치지 않으므로 3D를 쓸 수 없어도 나옵니다. 코드는 `matrix-view`의 `src/slice.rs`에 있습니다. TypeScript 엔진의 `slice`와 같은 규칙입니다.

```rust
let shown = slice(&matrix, &SliceQuery {
    date: "2026-01-01",
    accounts: None,                         // 기본 계좌
    slice: GridSlice::Product("product_a"), // 고정한 축과 ID
    situation: None,
    include_pending: false,
})?;
```

결과 `Slice`의 모양입니다. 같은 이름의 메서드로 읽고, `serde::Serialize`로는 아래 키를 냅니다.

| 키 | 내용 |
|---|---|
| `axis`, `id` | 고정한 축(`account`, `product`, `metric`)과 ID |
| `combination` | 상품마다 묻는 항목의 표. 없으면 적지 않음 |
| `account` | 계좌 단위 항목의 표. 없으면 적지 않음 |
| `footnotes` | 두 표를 하나로 보고 매긴 번호 순서의 각주 문장 |

표(`SliceTable`)는 `rowAxis`, `columnAxis`, `rows`, `columns`, `cells`를 가집니다. `rows`와 `columns`는 ID와 분류의 이름(`id`, `name`)이고, `cells[r][c]`는 `rows[r]`과 `columns[c]`의 칸입니다. 칸은 `table`의 `MarkedCell`과 같아 `kind`, `text`, 있으면 `pending`과 `marks`를 냅니다.

| 단면 | `combination` | `account` |
|---|---|---|
| 계좌 | 상품 행, 항목 열 | 그 계좌 한 행, 계좌 단위 항목 열 |
| 상품 | 항목 행, 계좌 열 | 없음 |
| 상품마다 묻는 항목 | 상품 행, 계좌 열 | 없음 |
| 계좌 단위 항목 | 없음 | 그 항목 한 행, 계좌 열 |

- 계좌는 넣은 계좌, 상품은 분류의 모든 상품, 항목은 넣은 계좌 전체를 보고 `ruled_metrics`가 남기는 항목입니다(#103). 모두 분류의 순서입니다. 계좌 단면도 그 계좌 하나가 아니라 넣은 계좌 전체로 항목을 정하므로, 큐브와 같은 열을 가집니다. 행이나 열이 없는 표는 만들지 않습니다.
- 읽는 순서는 `combination`의 행을 위에서 아래로 한 행씩, 그다음 `account`입니다. DISPLAY.md의 정면 보기와 같습니다. 칸의 값은 `grid`가 이미 조회한 칸의 답에 `cell_value`와 같은 계산(`value_of`)을 적용해 얻고, 번호는 `table`과 같은 함수(`number`)로 이 순서대로 매깁니다. 칸마다 다시 조회하지 않으면서도 값은 값 하나 계산과, 번호는 #108의 표와 같습니다. `tests/slice_data.rs`가 실제 데이터의 고를 수 있는 모든 단면에서 이것과, 행과 열이 위 모양인지를 확인합니다.
- 미검증 규칙은 넣지 않습니다. 큐브의 격자와 같습니다.
- 날짜와 넣은 계좌는 남길 항목을 구하는 `ruled_metrics`가 먼저 검사하고, 그 `QueryError`가 `SliceError::Query`로 옵니다. 그다음 단면 ID가 분류에 있는지 보고, 없으면 `SliceError::NotInCube`입니다. 그 뒤에 단면으로 좁힌 격자를 읽어 단면의 칸만 조회하고, 단면이 큐브의 모양에 없으면 역시 `SliceError::NotInCube`입니다. 분류에 없는 ID, 넣지 않은 계좌, 규칙이 없는 항목, 남는 항목이 없을 때의 상품이 모두 여기에 듭니다. 글은 `<축> "<ID>" is not in the cube`입니다. #121 전에는 분류에 없는 ID가 좁힌 격자의 검사에서 `UnknownId`로 나왔습니다. 두 엔진이 같은 오류를 내도록 격자를 읽기 전에 분류를 봅니다.
- 표의 행과 열을 바꾸는 일은 하지 않습니다. 예제의 표가 합니다.

## 큐브의 화면 모델

이슈 [#110](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/110)에서 전체 보기의 칸을, [#111](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/111)에서 단면 분리를 만들었습니다. 조회 결과에서 어느 칸을 어디에 어떤 모양으로 그릴지 계산합니다. 렌더러가 알아야 하는 것은 이 모델이 전부입니다. 규칙은 [DISPLAY.md](../view/DISPLAY.md)의 "3D 큐브"가 정하고, 코드는 `matrix-view`의 `src/cube.rs`에 있습니다.

```rust
let model = cube(&matrix, &CubeQuery {
    date: "2026-01-01",
    accounts: None, // 기본 계좌
    view: &CubeView::Slice(SliceRef::Account("general".to_owned())),
    include_pending: false,
})?;
model.accounts();                      // 큐브에 든 계좌, 분류의 순서
model.cells();                         // 칸마다 좌표, 자리, 모양, 흐림
model.sliceable().ids(Axis::Metric);   // 고를 수 있는 단면의 ID
model.focus();                         // 정면에서만. 면을 마주 보는 시점
model.headers();                       // 정면에서만. 행과 열의 이름
model.frame();                         // 블록을 감싸는 틀의 두 점
model.axes();                          // 틀이 있을 때 계좌, 상품, 항목
```

| `CubeCell` | 내용 |
|---|---|
| `account()`, `product()`, `metric()` | 칸의 좌표. 세 ID. 계좌 단위 항목의 칸은 `product()`가 `None` |
| `at()` | 칸의 가운데 자리. `[x, y, z]`, 칸의 20분의 1 단위의 정수 |
| `look()` | `Look::Empty` 또는 `Look::Block(Tone)` |
| `dimmed()` | 단면을 빼낼 때 제자리에 남아 흐린 칸 |
| `label()` | 정면에서 칸에 보일 값과 각주 번호(`MarkedCell`). 2D 표에서 빈칸인 칸과 정면이 아닌 보기에서는 `None` |

- 칸은 넣은 계좌 × 분류의 모든 상품 × 규칙이 있는 항목(#103의 `ruled_metrics`)입니다. 계좌, 상품, 항목의 순서이고 각각 분류의 순서입니다. 계좌 단위 항목은 상품 축에 자리가 없어 전체 보기에 넣지 않습니다.
- 비어 있는 칸도 자리를 가집니다. 값이 채워지거나 비어도 큐브의 크기는 칸의 수로만 정해집니다.
- 자리의 원점은 큐브의 가운데입니다. `x`는 계좌를 왼쪽에서 오른쪽으로, `y`는 상품을 위에서 아래로(아래로 갈수록 작아짐), `z`는 항목을 앞쪽으로(뒤의 항목일수록 커짐) 놓습니다. 칸 사이는 한 칸입니다.
- 자리와 길이는 칸 하나를 `CELL`(20)로 보는 정수로 담습니다. 칸이 짝수 개인 줄의 가운데는 반 칸 자리에 오고, 계좌 단위 항목의 줄은 가장 아래 상품 줄에서 칸 1.25개 아래에, 틀은 가장 바깥 블록의 중심에서 칸 0.6개 밖에 옵니다. `matrix-view`는 부동소수를 쓰지 않으므로 셋을 모두 정확히 담는 가장 작은 단위로 담고, 렌더러가 `matrix_view::CELL`로 나눕니다. 줄의 `i`번째 칸은 `CELL / 2 × (2i − (n − 1))`입니다. 단위는 #110에서 반 칸, #111에서 4분의 1 칸이었고, 틀의 여백을 담으려고 #113에서 바꿨습니다. 렌더러는 숫자를 외우지 않고 `CELL`을 읽습니다.
- 모양과 색의 이름은 값 하나(`cell_value`와 같은 계산, 기본 가정)의 `kind`에서 `Look::of` 한 곳이 정합니다. 값 하나의 `Kind`와 `ShownState`를 빠짐없이 `match`하므로, `kind`를 더하면 이 표를 고치기 전에는 컴파일되지 않습니다.

| 값 하나 | `look()` |
|---|---|
| `rate`, `amount`, `duration`, `requirement`, `unlimited`, `no_enrollment_requirement` | `Block(Tone::Value)` |
| `exempt` | `Block(Tone::Exempt)` |
| `deferred` | `Block(Tone::Deferred)` |
| `allowed` | `Block(Tone::Allowed)` |
| `ineligible`, `not_applicable`, `blank` | `Empty` |

- 정부안만 있는 칸(`pending`)이 블록이면 색의 이름은 `Tone::Pending`입니다. 비어 있는 칸은 그대로 비어 있습니다.
- `Look::Empty`에는 색이 없으므로 빈칸에 색이 있는 상태를 적을 수 없습니다.
- 모델은 계좌 이름이나 색의 값을 담지 않습니다. 색의 실제 값은 렌더러가 가집니다.
- 미검증 규칙은 넣지 않습니다. 조회 오류는 `grid`의 `QueryError`가 `SliceError::Query`로 옵니다.

### 보기와 단면 분리

- 보기는 값 하나인 `CubeView`(`Full`, `Slice(SliceRef)`, `Front(SliceRef)`)입니다. 정면도 단면을 가지므로 "단면 없는 정면"을 적을 수 없습니다. `SliceRef`는 축과 ID를 함께 가지는 `Account(String)`, `Product(String)`, `Metric(String)`입니다. 위 "엔진의 상태"의 `AccountId` 같은 ID 타입은 아직 없어 `String`으로 둡니다.
- 단면을 고르면 그 단면의 칸은 그 축의 좌표만 바뀌어 큐브 밖으로 빠지고, 나머지 칸은 제자리에서 `dimmed()`가 참입니다. 계좌 단면은 `x`가 작은 쪽(왼쪽), 상품 단면은 `y`가 큰 쪽(위), 항목 단면은 `z`가 큰 쪽(앞)입니다. 거리는 그 축의 가장 바깥 줄의 중심에서 두 칸입니다.
- 정면은 칸의 자리가 단면과 같고, 흐린 칸은 모델에 없습니다. 아래 "정면"이 더하는 것을 가집니다.
- 계좌 단위 항목의 칸은 전체 보기에 없고, 그 계좌의 단면과 그 항목의 단면에만 한 줄로 나옵니다. 줄은 큐브의 칸과 같은 `x`를 쓰고, `y`는 가장 아래 상품 줄에서 칸 1.25개 아래, `z`는 계좌 단위 항목끼리의 순서로 정합니다. 계좌 단면에서는 계좌의 칸과 함께 왼쪽으로 빠지고, 항목 단면에서는 그 항목의 줄이 계좌 단위 항목 줄의 가장 바깥에서 두 칸 앞으로 빠집니다. 이때 큐브의 칸은 모두 흐립니다. 칸의 순서는 큐브의 칸 다음입니다.
- 움직임은 모델에 없습니다. 렌더러가 앞의 모델과 다음 모델 사이를 움직입니다(#133).

### 고를 수 있는 단면

- `sliceable().ids(axis)`가 축마다 단면이 성립하는 ID를 분류의 순서로 줍니다. 항목은 큐브의 항목 다음에 계좌 단위 항목이 옵니다. 넣지 않은 계좌, 규칙이 없어 뺀 항목, 큐브 항목이 하나도 없을 때의 상품은 없습니다.
- 단면이 성립하는지는 `slice.rs`의 `Shape::has_slice` 한 곳이 정합니다. 단면의 값(`slice`)의 표를 만드는 계획이 비지 않는지를 보므로, 큐브의 목록, 큐브의 보기 검사, 단면의 값이 같은 판단을 씁니다. 예제와 엔진은 이 목록을 읽습니다.
- 목록에 없는 단면으로 `cube`를 부르면 `SliceError::NotInCube`입니다. 분류에 없는 ID도 같습니다. `slice`나 `grid`를 부르기 전에 `has_slice`가 ID를 거르므로 `UnknownId`가 나오지 않습니다. JS에서는 두 엔진 모두 `axis`와 `id`를 담은 `not_in_cube`입니다(#121).

### 정면

이슈 [#112](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/112)에서 만들었습니다. 규칙은 DISPLAY.md의 "단면 분리" 뒷부분입니다.

- **시점.** `focus()`의 `Focus`가 면을 마주 보는 방향 `toward()`, 화면의 위 `up()`, 단면의 칸 가운데가 차지하는 범위 `low()`와 `high()`, 칸의 끝에서 끝까지의 가로 `width()`와 세로 `height()`를 줍니다. 모두 `CELL` 단위의 정수이고 방향은 단위 벡터입니다. 범위와 가로, 세로는 칸만 셉니다. 이름은 칸에서 한 칸 밖에 있으므로, 면에 카메라를 맞추는 쪽(#135)이 `headers()`의 자리를 함께 넣어야 합니다. TypeScript 엔진의 `focus`와 같습니다. 계좌 단면은 왼쪽에서(`toward` `[-1, 0, 0]`), 상품 단면은 위에서 뒤쪽을 화면 위로(`up` `[0, 0, -1]`), 항목 단면은 앞에서 봅니다.
- 면의 가운데는 주지 않고 `low()`와 `high()`의 중점으로 둡니다. 계좌 단면의 세로처럼 가운데가 두 단위 사이에 오는 일이 있어 정수로 담을 수 없기 때문입니다. 렌더러가 중점을 구합니다. 카메라의 거리는 #135가 정합니다.
- **글자.** 칸의 `label()`은 같은 단면의 `slice`(#109)가 그 칸에 내는 `MarkedCell`과 같습니다. 큐브가 칸의 모양을 정할 때 이미 구한 값 하나를 쓰고, 정면의 칸을 DISPLAY.md의 읽는 순서(조합 칸을 화면의 위에서 아래로 행마다 왼쪽에서 오른쪽으로, 그다음 계좌 단위 항목의 칸)로 늘어놓아 `slice`와 같은 함수(`number`)로 번호를 매깁니다. 이 순서가 `slice`가 표를 읽는 순서와 같으므로 글자와 번호가 같습니다. `tests/cube_front.rs`가 모든 정면의 칸이 `slice`와 같음을, 같은 행에 각주가 둘인 칸으로 번호의 순서를 확인합니다. 정면을 만들 때 `slice`를 다시 부르지 않으므로 조회는 한 번입니다.
- 2D 표에서 빈칸인 칸은 `None`입니다. `—`나 `불가`처럼 큐브에서 블록이 없는 칸도 2D 표에 글자가 있으면 그 글자를 가집니다. 정면은 2D 표와 같은 값을 보이기 때문이고, TypeScript 엔진과 같습니다. 각주의 문장은 모델에 없고, 표는 `slice`가 줍니다.
- **이름.** `headers()`의 `Header`가 축, ID, 분류의 이름, 자리 `at()`, 글자가 자라는 방향 `away()`를 가집니다. 행의 이름이 먼저, 열의 이름이 다음이고 각각 분류의 순서입니다. 행은 보는 사람의 왼쪽에, 열은 면의 위에 놓이고, 칸의 가장 바깥 가운데에서 한 칸 밖입니다. 고정한 축의 이름은 없습니다.

| 단면 | 행(왼쪽, 위에서 아래) | 열(위, 왼쪽에서 오른쪽) |
|---|---|---|
| 계좌 | 상품 | 항목 |
| 상품 | 항목 | 계좌 |
| 항목 | 상품 | 계좌 |

- 계좌 단면의 계좌 단위 항목 줄은 판의 아래에 따로 이름이 붙고(`away()`가 화면의 아래), 칸에 글자가 있는 항목만 이름을 가집니다. 계좌 단위 항목의 단면에는 상품이 없으므로 행의 이름이 없습니다.
- 행과 열의 표는 `cube.rs`의 `lines` 한 곳에 있습니다. 글자를 그리는 일과 크기를 맞추는 일은 렌더러가 합니다(#136, #137).
- TypeScript 엔진은 정면에서도 흐린 칸을 모델에 두고 렌더러가 그리지 않습니다. 이 엔진은 #112의 결정대로 모델에서 뺍니다. 정면으로 들어가고 나올 때 흐린 칸이 옅어지는 움직임은 렌더러가 앞의 모델과 견주어 만듭니다(#133).

### 틀과 축의 제목

이슈 [#113](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/113)에서 만들었습니다. 규칙은 DISPLAY.md의 "칸의 모양과 색"에서 틀과 축을 말하는 부분입니다.

- **틀.** `frame()`의 `Frame`이 상자의 두 꼭짓점 `low()`와 `high()`를 줍니다. 그려진 블록의 가운데가 차지하는 범위를 모든 방향으로 칸 0.6개(`CELL`로 12) 넓힌 상자입니다. 격자가 아니라 블록을 따르는 것은 바깥 줄의 칸이 비어 있는 일이 많아, 격자의 끝에 틀을 두면 그려진 것에서 떨어져 보이기 때문입니다. TypeScript 엔진과 같습니다.
- 틀은 큐브의 칸(조합 단위 항목의 칸)만 셉니다. 계좌 단위 항목의 줄은 셈에 넣지 않습니다.
- 단면을 빼내도 틀은 빼내기 전의 배치에서 구합니다. 그래서 단면에서 틀이 커지지 않습니다.
- 틀이 없는 경우는 셋입니다. 정면, 블록이 하나도 없는 큐브, 조합 단위 항목이 하나도 없어 큐브의 칸이 없는 큐브입니다.
- **축.** `axes()`가 틀을 따라 그릴 축을 계좌, 상품, 항목의 차례로 줍니다. 틀이 없으면 비어 있습니다. 계좌 단위 항목의 축은 없습니다.
- 축의 제목은 `Axis::title()`이 줍니다. `계좌`, `상품`, `항목`처럼 축을 가리키는 말이고, 계좌나 상품의 이름이 아닙니다.
- 틀, 막대, 제목을 그리는 일과 축이 만나는 꼭짓점을 고르는 일은 렌더러가 합니다(#131, #132).

### 테스트

- `tests/cube.rs`가 고정된 데이터에서 자리, 모양, 색의 이름을 확인합니다.
- `tests/cube_slice.rs`가 고정된 데이터에서 고를 수 있는 단면의 목록, 세 축과 계좌 단위 항목의 단면에서 빠진 칸의 자리와 흐린 칸, 큐브에 없는 단면의 오류를 확인합니다.
- `tests/cube_front.rs`가 고정된 데이터에서 세 축과 계좌 단위 항목의 정면의 시점, 글자와 번호가 `slice`와 같음, 이름의 자리와 방향, 화면에서 읽는 순서가 DISPLAY.md와 같음을 확인합니다.
- `tests/cube_frame.rs`가 고정된 데이터에서 틀의 범위, 단면에서 틀이 그대로임, 틀이 없는 세 경우, 축의 차례와 제목을 확인합니다.
- `tests/cube_data.rs`가 실제 데이터에서 칸의 수와 자리가 겹치지 않음을, 고를 수 있는 모든 단면에서 빠진 칸이 있고 자리가 겹치지 않으며 틀이 전체 큐브와 같음을 확인합니다.
- `tests/cube_selection.rs`가 고정된 데이터에서 고른 칸의 표시, 빈 칸과 정면과 계좌 단위 항목의 칸 고르기, 고를 수 없는 칸의 오류를 확인합니다.

## wasm 패키지

이슈 [#116](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/116)에서 `matrix-wasm` crate를 만들었습니다. 데이터를 받아 합치고 칸 조회를 부르는 데까지입니다. 묶음의 모양은 [RUST_PACKAGE.md](RUST_PACKAGE.md)를 따릅니다.

```js
import init, { createMatrix } from '@gzupark/matrix-engine-rust/query';
await init();
const matrix = createMatrix({ taxonomy, sources, rules: { 'rules/isa.json': isa } }); // 파일을 JSON.parse한 값
const result = matrix.cell({ date: '2026-01-01', account: 'general', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' });
```

| 이름 | 받는 것 | 돌려주는 것 | 던지는 것 |
|---|---|---|---|
| `createMatrix(dataset)` | `Dataset`. `taxonomy`, `sources`는 파일을 `JSON.parse`한 값, `rules`는 이름을 키로 한 그 값(#204) | `Matrix` | `DataError`, 모양이 틀리면 `QueryError` |
| `matrix.cell(query)` | `CellQuery`. `date`, `account`, `metric`, 그리고 있을 수 있는 `product`, `include_pending`, `include_unverified` | `CellResult`. 계약 사례의 `expected`와 같은 모양 | `QueryError` |
| `matrix.ruled(query)` | `CellQuery`(#204) | 그 칸의 항목 자체에 그날 걸리는 규칙이 있는지. `cell`처럼 규칙을 고르되 거래 불가로 가려진 규칙도 셈 | `cell`과 같음 |
| `matrix.diffGrid(query)` | `DiffGridQuery`. `grid`의 `date` 대신 `from`, `to`(#204) | `GridResult<DiffResult>`. 칸마다 `diff`의 답. 계좌를 주지 않으면 두 날짜 가운데 한쪽에라도 걸리는 규칙이 있는 계좌 | `QueryError`. 날짜의 `key`는 `from`, `to` |
| `matrix.diff(query)` | `DiffQuery`. `cell`의 `date` 대신 `from`, `to`(#120) | `DiffResult`. 계약 사례의 `expected`와 같은 모양 | `QueryError` |
| `matrix.grid(query)` | `GridQuery`. `date`, 있을 수 있는 `accounts`(`string[]`), `slice`(`{ axis, id }`), `include_pending`, `include_unverified`(#120) | `GridResult<CellResult>`(`accounts`, `combination`, `account`). 칸마다 `cell`의 답 | `QueryError` |
| `matrix.taxonomy` | 없음. 읽을 때마다 새 객체(#120) | `Taxonomy`. 네 축의 항목을 파일에 기록된 그대로, 파일의 순서로 | 없음 |
| `matrix.rule(id)`, `matrix.source(id)` | 문자열 ID(#120) | `Recorded`. 파일에 기록된 그대로 | 없는 ID는 `unknown_id`, 문자열이 아니면 `invalid_argument`(`key`가 `id`) |
| `view.display(query)` | `DisplayQuery`. `cell`의 질의와 있을 수 있는 `situation`(#121) | `CellDisplay`. 계약 사례 `display`의 `expected`와 같은 모양 | `QueryError`. 고를 수 없는 상황은 `invalid_argument`(`expected`가 `SelectableSituation`) |
| `view.displayTable(query)` | `TableQuery`. `date`, `cells`(`{ account, product?, metric }`의 목록), 있을 수 있는 `situation`, `include_pending`, `include_unverified`(#121) | `DisplayTable`. 계약 사례 `display_table`의 `expected`와 같은 모양 | `QueryError`. 키의 타입을 `date`, `cells`, 두 플래그, `situation`의 차례로 먼저 모두 보고(칸은 모양이 틀린 첫 칸의 `account`, `metric`, `product`, 목록이 아니면 `expected`가 `TableCell[]`), 타입이 맞으면 잘못된 첫 칸의 문제 |
| `view.slice(query)` | `SliceQuery`. `date`, 있을 수 있는 `accounts`, `include_pending`, `axis`, `id`, 있을 수 있는 `situation`(#121) | `Slice`. 엔진의 `slice()`와 같은 모양 | `QueryError`. 큐브에 없는 단면은 `not_in_cube`, 틀린 축은 `invalid_argument`(`key`가 `axis`, `expected`가 `Axis`) |
| `view.situations` | 없음. 읽을 때마다 새 목록(#121) | `SelectableSituation[]` | 없음 |
| `view.cube(query)` | `CubeQuery`. `date`, 있을 수 있는 `accounts`, `include_pending`, `view`(`CubeView`, 없으면 전체), `selection`(`CellRef`)(#204). 큐브가 있는 진입점에만 있음 | `CubeModel`. 같은 날짜, 계좌, 보기의 엔진이 보이는 `cube`와 같음. `view`는 받은 보기이고, 주지 않으면 `{ mode: 'full' }`(#237). 고를 수 없는 `selection`은 TypeScript 엔진처럼 아무 칸도 고르지 않음 | `QueryError`. 큐브에 없는 단면은 `not_in_cube`, 틀린 `view`는 `invalid_argument`. 모양이 틀린 `selection`은 TypeScript 엔진처럼 선택이 없는 것으로 봄 |

- `display`, `displayTable`, `slice`, `situations`, `cube`는 TypeScript 엔진처럼 `createView(matrix)`가 만든 `View`에 있습니다(#204). `View`는 `Matrix`의 데이터를 `Rc`로 함께 가지므로 `Matrix`를 먼저 `free()`해도 그대로 씁니다.

- 키의 이름은 계약 사례의 `query`와 같습니다. `include_pending`처럼 밑줄로 씁니다. 결과의 키(`rule_id`)와 맞춥니다.
- `rules`는 평범한 객체(`{}`나 `Object.create(null)`)여야 합니다. 프로토타입이 `null`이거나 프로토타입의 프로토타입이 `null`인 객체로 보므로, iframe이나 Node의 `vm`처럼 다른 realm에서 만든 객체도 받습니다. `Map`이나 배열은 타입이 틀린 값입니다. 규칙 파일을 넘기는 순서는 결과와 문제의 순서를 바꾸지 않습니다(아래 "데이터를 합치는 방법"). 이름은 문제를 알릴 때만 씁니다.
- `taxonomy`는 TypeScript 엔진처럼 분류 파일의 항목을 기록된 그대로, 모든 키(`note`, 상품의 `kind`, `listing`, `exposure` 등)와 함께 줍니다(#204). `matrix-query`의 `Member`는 읽는 `id`, `name` 곁에 기록을 그대로 두고 직렬화할 때 그 기록을 냅니다. 선언(`Member`, `Account`, `Product`, `Metric`)은 TypeScript 엔진의 것과 같은 모양을 손으로 씁니다.
- `grid`의 `slice`가 `{ axis, id }`가 아니거나 `axis`가 셋 가운데 하나가 아니면 `key`가 `slice`, `expected`가 `GridSlice`인 `invalid_argument`입니다. `expected`는 원시 타입이 아니면 선언의 타입 이름(`GridSlice`, `CubeView`, `CellRef`, `SelectableSituation`, `Axis`, `TableCell[]`)을 씁니다. 쓰는 쪽이 선언에서 그 이름을 찾을 수 있기 때문입니다. 두 엔진의 선언이 같은 이름을 쓰므로 TypeScript 엔진도 같은 값을 씁니다(#121).
- `.`은 feature `cube`를 켠 빌드(`Engine`과 조회), `./query`는 끈 빌드(조회만)입니다. 빌드 스크립트가 두 번 빌드합니다.

### 질의의 모양

- 받는 값을 `js_sys`로 직접 읽습니다(`src/argument.rs`). 키마다 타입을 보고, 틀린 키를 모두 모아 `invalid_argument` 문제로 알립니다. 모양이 틀리면 뜻(없는 ID, 날짜)은 검사하지 않습니다.
- `undefined`는 없는 값입니다. `null`은 없는 값이 아니라 타입이 틀린 값입니다. TypeScript 엔진과 같습니다.
- 문제의 순서는 `date`, `account`, `metric`, `product`, `include_pending`, `include_unverified`입니다. `grid`는 `date`, `include_pending`, `include_unverified`, `slice`, `accounts`입니다. 둘 다 TypeScript 엔진이 읽는 순서와 같습니다.
- 타입이 틀린 키가 하나라도 있으면 그 `invalid_argument` 문제만 알립니다. 없는 ID, 날짜, 큐브에 없는 단면, 고를 수 없는 상황 같은 뜻의 문제는 모양이 맞을 때만 봅니다. 모든 질의에 같은 규칙이고, `grid`도 모양이 틀리면 `slice`와 `accounts`의 ID를 검사하지 않습니다. 타입이 틀린 값으로는 질의의 나머지를 뜻으로 읽을 수 없기 때문입니다. #121에서 TypeScript 엔진도 이 규칙을 따르게 했습니다. 그 전의 TypeScript 엔진은 뜻의 문제를 함께 알렸습니다.
- 객체가 아니면 `key`가 `query`(`createMatrix`는 `dataset`)인 문제 하나입니다.
- `expected`는 `string`, `boolean`, `object`, `object of strings`, `string[]`, `GridSlice`, `SelectableSituation`, `TableCell[]`, `Axis` 가운데 하나이고, 엔진의 메서드는 `function`, `CubeView`, `CellRef`도 씁니다. 글은 TypeScript 엔진과 같은 `<key> must be a <expected>`이고, 모음으로 시작하는 말 앞에는 `an`을 씁니다.
- 처음에는 `serde-wasm-bindgen`으로 읽으려 했으나, 첫 틀린 키에서 멈추고 오류가 `QueryError`가 아니어서 직접 읽었습니다.
- 읽다가 던지는 키(getter, Proxy)는 없는 값으로 보지 않고 타입이 틀린 값으로 알립니다. `rules`의 키를 읽는 `Object.entries`도 던지는 것을 잡습니다.

### 오류

- `DataError`와 `QueryError`는 진입점이 내보내는 class의 진짜 `Error`입니다(#204). 쓰는 쪽은 `instanceof`나 `name`으로 가립니다.
- 문제는 `{ code, ...필드, message }`입니다. `code`는 Rust 열거형의 이름을 밑줄로 쓴 것이고, `message`는 Rust의 `Display`와 같은 한 줄입니다. `Error`의 `message`는 문제의 `message`를 줄바꿈으로 이은 것입니다.

| 오류 | `code` | 필드 |
|---|---|---|
| `DataError` | `invalid_json`, `unsupported_version` | `origin` |
| | `malformed_file` | `origin`, 있으면 `key`, `index` |
| | `duplicate_id` | `kind`, `id`, `origins` |
| | `unknown_component` | `origin`, `rule`, `component` |
| | `unsupported_rate` | `origin`, `rule` |
| | `unsupported_rate_sum` | `account`, 있으면 `product`, `metric` |
| | `unsupported_number` | `origin`, `rule`. `matrix-wasm`이 찾음 |
| `QueryError` | `invalid_date` | `key`, `date` |
| | `unknown_id` | `kind`, `id` |
| | `product_not_allowed` | `metric`, `product` |
| | `product_required` | `metric` |
| | `invalid_argument` | `key`, `expected` |
| | `not_in_cube` | `axis`, `id`. 큐브에 없는 단면. 분류에 없는 ID도 포함 |
| | `not_selectable` | `account`, 있으면 `product`, `metric`. 고를 수 없는 칸 |

- 문제를 JS의 모양으로 바꾸는 것은 `matrix-wasm`의 `src/error.rs`입니다.
- 문제가 나온 곳은 TypeScript 엔진처럼 `origin`으로 적습니다(#204). 그 전에는 `input`으로 적었습니다. `matrix-query`의 `DataProblem`도 글자 대신 `Origin`(`Taxonomy`, `Sources`, `Rules { label }`)을 가지고, `matrix-wasm`이 그것을 `{ input: 'taxonomy' }`, `{ input: 'sources' }`, `{ input: 'rules', label }`로 씁니다.

### TypeScript 타입

- `matrix-query`의 feature `ts`가 `CellResult`, `Entry`, `DiffResult`, `GridResult`, `Taxonomy`와 그 안의 타입에 `ts_rs::TS`를 derive합니다. `DiffResult`의 `DiffStatus`와 `Change`의 `kind`, 항목의 `Scope`는 선언에서도 union입니다. `matrix-wasm`은 그 feature를 켜고, 입력(`Dataset`, `CellQuery`)과 문제(`DataProblem`, `QueryProblem`)를 자기 타입에서 만듭니다.
- 값 하나(`CellDisplay`)와 표의 칸(`MarkedCell`)은 `kind`마다 있을 수 있는 키가 다릅니다. 빈칸(`blank`)은 `kind`와 빈 `text`만 가집니다. Rust의 `CellValue`와 `MarkedCell`은 손으로 직렬화하므로 ts-rs가 이 나뉨을 만들 수 없어, `DisplayKind`와 두 타입을 `src/types.rs`의 테스트 안에 글로 둡니다. `test/types.test.mjs`가 계약 사례의 모든 `kind`가 `DisplayKind`에 있는지 확인합니다(#121).
- 선언은 `crates/wasm/src/types.d.ts`에 커밋하고 `typescript_custom_section`으로 패키지의 `.d.ts`에 넣습니다. `src/types.rs`의 테스트가 커밋된 파일과 Rust 타입이 만드는 선언을 견주고, 다르면 실패합니다.
- `DataError`와 `QueryError`는 `Error`를 넓힌 인터페이스로 그 파일에 적습니다. 두 인터페이스는 Rust 타입에서 만들 수 없어 그 테스트 안에 글로 둡니다.
- 생성자와 `cell`의 인자와 결과에 `unchecked_param_type`, `unchecked_return_type`으로 타입의 이름을 붙입니다. `test/types.test.mjs`가 패키지의 `.d.ts`에 `any`가 없음을 확인합니다. wasm-bindgen이 `init()`의 결과로 적는 `InitOutput`은 wasm의 날 내보내기이고 `any`를 담으므로 이 검사에서 뺍니다.
- `rule`과 `source`가 돌려주는 기록은 `Recorded`(`{ [key in string]?: JsonValue }`)입니다. 키는 스키마가 정하고 엔진은 그 일부만 읽으므로, 스키마의 모양을 타입으로 옮기지 않았습니다. `Recorded`도 `src/types.rs`의 테스트 안에 글로 둡니다.
- `Entry`의 `value`는 기록된 그대로의 JSON이라 `JsonValue`로 적힙니다. 값의 종류마다 타입을 나누는 일은 하지 않았습니다.
- `value`의 키는 규칙 파일에 적힌 순서로 나옵니다. `matrix-query`가 `serde_json`의 `preserve_order`를 켭니다. 끄면 키가 알파벳 순이 되어 TypeScript 엔진과 순서가 달라집니다.

### 금액의 범위

- 금액은 JS의 숫자로 나갑니다. #116에서 쓴 `serde-wasm-bindgen`의 JSON 호환 모드는 `2^53 - 1`보다 큰 정수를 JS 숫자로 바꾸지 못해 오류를 냈고, `u64`보다 큰 수는 `serde_json`이 부동소수로 읽어 값이 바뀌었습니다. 지금의 `JSON.parse`는 큰 정수를 알리지 않고 가까운 부동소수로 바꿉니다. 아래 검사가 그런 수를 합칠 때 막습니다.
- 그래서 규칙 스키마(`schemas/rules.schema.json`)의 금액에 `maximum`을 `Number.MAX_SAFE_INTEGER`로 두었습니다. 저장소의 데이터와 패키지의 `./data`는 이 범위 안입니다. 패키지 밖의 데이터는 받치지 않습니다([RUST_PACKAGE.md](RUST_PACKAGE.md) "엔진 버전과 데이터의 짝").
- 엔진은 스키마 검사를 하지 않습니다. 그래서 `createMatrix`가 합치기 전에 `matrix-wasm`의 `src/number.rs`가 규칙의 `value` 안의 숫자를 봅니다. JS의 숫자가 정확히 담지 못하는 수(절댓값이 `Number.MAX_SAFE_INTEGER`보다 큰 정수, `u64`를 넘어 부동소수로 읽힌 수)가 있으면 그 규칙을 `unsupported_number` 문제로 알립니다. 합치기의 문제와 함께 `DataError` 하나에 담고, 합치기의 문제 뒤에 둡니다.
- 이 검사는 JS로 내보낼 때만 생기는 제약이라 `matrix-wasm`에 둡니다. `matrix-query`는 바뀌지 않았습니다. 그래서 조회가 `cell`에서 이름 없는 `Error`를 던지는 길이 없습니다.

### 테스트

- `test/`의 JS 테스트는 `scripts/build-package.mjs`가 만든 `target/package`를 `test/node_modules/@gzupark/matrix-engine-rust`로 이어 패키지의 이름으로만 가져옵니다. 묶음의 안쪽 파일을 경로로 가져오지 않습니다.
- `cell.test.mjs`는 `tests/contract/data`를 넘겨 `cases.json`의 `cell` 사례를 모두 견줍니다. `diff.test.mjs`는 `diff` 사례를 모두 견주고, `grid.test.mjs`는 전체 조회의 칸마다 `cell`의 답과 같음과 단면, 계좌, 잘못된 입력을, `records.test.mjs`는 분류와 기록된 규칙, 출처를 확인합니다(#120). `display.test.mjs`는 `display`, `display_table` 사례를 모두 견주고 상황의 목록과 잘못된 입력을, `slice.test.mjs`는 단면의 칸이 `display`와 같음과 상황, 계좌, 잘못된 입력을 확인합니다(#121). `errors.test.mjs`, `problems.test.mjs`, `arguments.test.mjs`가 오류의 이름과 문제를, `copies.test.mjs`가 받은 값과 넘긴 값을 바꿔도 답이 그대로임을, `types.test.mjs`가 선언을 확인합니다.
- Node에서는 `initSync`에 wasm의 바이트를 넘겨 띄웁니다.
- `package.test.mjs`는 묶음을 저장소 밖의 임시 프로젝트에 설치해 파일 목록, 칸 조회, 번들러 빌드, 타입 검사를 확인합니다(#122). 자세한 것은 [RUST_PACKAGE.md](RUST_PACKAGE.md)의 "설치해 쓰는 검사"에 있습니다.

## 엔진의 JS 바인딩

이슈 [#117](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/117)에서 `matrix-engine`(#114)의 API를 JS에 내보였습니다. 코드는 `matrix-wasm`의 `src/engine.rs`이고 feature `cube`에서만 있습니다.

```js
import init, { createEngine, createMatrix } from '@gzupark/matrix-engine-rust';
await init();
const engine = createEngine(createMatrix(data), { date: '2026-01-01' });
const stop = engine.subscribe((state) => render(state, engine.cube));
engine.setAccounts(['general', 'isa_brokerage']);
stop();
engine.dispose(); // 그리기만 뗌
engine.free();
```

| 이름 | 하는 일 | 던지는 것 |
|---|---|---|
| `createEngine(matrix, { date })` | 기본 계좌로 엔진을 만듦(#204 전에는 `new Engine`). `Matrix`는 `Rc`로 함께 가지므로 JS에서 `Matrix`를 먼저 없애도 됨 | 날짜가 틀리면 `QueryError` |
| `engine.state` | `EngineState`(`date`, `accounts`, `view`, 있으면 `selection`, `autoRotate`, `frontLocked`). 읽을 때마다 새 객체. `autoRotate`, `frontLocked`는 TypeScript 엔진과 같은 이름 | 없음 |
| `engine.cube` | `CubeModel`. 지금 큐브의 화면 모델. 읽을 때마다 새 객체. `view`는 TypeScript 엔진처럼 그 모델을 만든 보기(#237) | 없음 |
| `engine.setAccounts(accounts)` | 넣을 계좌를 바꿈. 분류의 순서로 겹치지 않게. 단면이 더 성립하지 않으면 같은 알림 안에서 전체 보기로 돌아감 | 문자열 목록이 아니거나 없는 계좌면 `QueryError`. 상태는 그대로 |
| `engine.setView(view)` | 보기를 바꿈(#118). `view`는 `CubeView` | 모양이 틀리면 `invalid_argument`(`expected`가 `CubeView`), 큐브에 없는 단면이면 `not_in_cube`의 `QueryError`. 상태는 그대로 |
| `engine.select(cell)` | 칸을 고름(#119). `cell`은 `CellRef`이고 `null`이나 `undefined`면 선택을 지움. 빈 곳을 누른 처리가 둘 중 하나를 넘기기 때문. 계좌나 보기가 바뀌어 더 고를 수 없게 되면 같은 알림 안에서 지워짐 | 모양이 틀리면 `invalid_argument`(`key`가 `cell`, `expected`가 `CellRef`), 고를 수 없는 칸이면 `not_selectable`(`account`, 있으면 `product`, `metric`)의 `QueryError`. 상태는 그대로 |
| `engine.back()` | 정면은 같은 단면으로, 단면은 전체로 되돌림. 전체에서는 아무 일도 없음 | 없음 |
| `engine.slice(options?)` | 지금 단면의 값(`Slice`). 전체 보기에서는 `undefined`. `options.situation`으로 상황을 고름 | `options`가 객체가 아니면 `invalid_argument`(`key`가 `options`, `expected`가 `object`), 고를 수 없는 상황이면 `invalid_argument`(`expected`가 `SelectableSituation`) |
| `engine.subscribe(listener)` | 바뀔 때마다 새 상태로 `listener`를 부름. 멈추는 함수를 돌려줌 | 함수가 아니면 `QueryError` |
| `engine.subscribeHover(listener)` | 마우스가 멈춘 칸을 `CubeHover`로, 그 칸을 떠나면 `undefined`로 `listener`를 부름(#138). 멈추는 함수를 돌려줌. 아래 "가리킨 칸" | 함수가 아니면 `QueryError` |
| `engine.attach(canvas, appearance?)` | canvas에 붙여 그림(#125). 앞에 붙인 것을 먼저 뗌. `appearance`는 `{ theme?, background? }`이고 기본은 어두운 테마와 투명 배경(#130). `AttachResult`(`{ ok: true }` 또는 `{ ok: false, reason: 'webgl_unavailable' }`)를 돌려줌 | `getContext` 함수가 없는 값이면 `invalid_argument`(`key`가 `canvas`, `expected`가 `HTMLCanvasElement`). `appearance`가 객체도 `null`도 `undefined`도 아니면 `key`가 `appearance`, `expected`가 `object`. 고를 수 없는 테마나 배경이면 `key`가 `theme`이나 `background`, `expected`가 `Theme`이나 `Background`. 잘못된 입력이면 앞에 붙인 것을 떼지 않음. 3D를 쓸 수 없는 것은 던지지 않음 |
| `engine.dispose()` | 그리기를 떼어 그리기에 쓴 자원을 풂. 엔진은 그대로 쓸 수 있고 다시 붙일 수 있음. 여러 번 불러도 같음(#125, #204) | 없음 |
| `engine.setAutoRotate(on)` | 큐브가 스스로 돌게 하거나 멈춤(#129). 바뀌면 듣는 쪽에 알림. 붙이기 전에 정해도 붙일 때 적용됨 | 불리언이 아니면 `invalid_argument`(`key`가 `on`, `expected`가 `boolean`) |
| `engine.setFrontLocked(on)` | 정면 보기의 회전을 잠그거나 풂(#135). 처음에는 잠금. 바뀌면 듣는 쪽에 알림. 보기를 바꿔도 그대로이고, 붙이기 전에 정해도 붙일 때 적용됨 | `setAutoRotate`와 같음 |
| `engine.resetCamera()` | 붙인 canvas의 시점을 처음으로 되돌림(#128). 붙이지 않았거나 3D를 쓸 수 없으면 아무 일도 없음. 상태가 바뀌지 않으므로 알리지 않음 | 없음 |
| `colors(theme?)` | 톤마다의 색과 `theme`에서 고른 칸의 테두리 색을 `#rrggbb`로 돌려줌(#56). 값은 렌더러의 `palette::color`, `palette::selected`이고 TypeScript 엔진의 `colors`와 같음. `null`과 `undefined`는 어두운 테마. 엔진이 아닌 진입점의 함수이고 `.`에만 있음 | 고를 수 없는 테마면 `invalid_argument`(`key`가 `theme`, `expected`가 `Theme`) |

- 메서드의 이름은 JS의 관례대로 `setAccounts`처럼 씁니다. 객체의 키(`include_pending`, `rule_id`)는 계약 사례와 맞추려고 밑줄로 쓰므로 둘이 다릅니다.
- 같은 값으로 바꾸거나 바꾸기에 실패하면 알리지 않습니다. 엔진의 `Outcome`이 `Changed`일 때만 알립니다(#114).
- 알림은 엔진의 빌림이 모두 끝난 뒤에 부릅니다. 메서드는 모두 `&self`를 받고 `RefCell`을 짧게 빌리므로, 알림 안에서 엔진을 다시 불러도 panic하지 않습니다. 돌려주는 JS 값은 `JSON.parse`로 만들어 상속된 setter를 부르지 않습니다(위 "돌려주는 값"). 그래도 엔진을 읽는 길은 모두 `with_engine` 하나를 거쳐, 오류를 포함한 JS 값을 빌림이 끝난 뒤에 만듭니다.
- 알림은 바뀐 순서대로 갑니다. 알림 안에서 바꾸면 그 변경은 지금 알리는 변경이 모든 알림 함수에 간 뒤에 알립니다. 그래서 알림 함수가 마지막으로 받은 상태가 늘 가장 새 상태입니다.
- 알림 함수마다 따로 만든 상태 객체를 받습니다. 한 함수가 받은 객체를 바꿔도 다른 함수에 닿지 않습니다.
- 상태 알림 함수가 던지면 상태를 바꾼 호출이 그 예외를 던집니다(TypeScript 엔진과 같음). 상태는 이미 바뀌었고, 뒤의 알림 함수는 부르지 않습니다.
- 누르기와 가리키기처럼 브라우저 이벤트에서 시작한 알림이 던지면 `globalThis.reportError`로 알리고, 없으면(Node) `console.error`로 알립니다.
- 알림 함수의 목록은 부르기 전에 복사합니다. 알림 안에서 멈추거나 더한 함수는 다음 변경부터 적용됩니다.
- 멈추는 함수는 여러 번 불러도 같습니다.
- wasm-bindgen이 만드는 `free()`와 `[Symbol.dispose]()`도 그대로 있습니다. `[Symbol.dispose]()`는 `free()`를 부르므로 `using`으로 만든 엔진도 `free()`로 풀립니다. `free()` 뒤의 호출은 wasm-bindgen의 `Error`(`null pointer passed to rust`)입니다. 그래서 쓰는 쪽은 `dispose()`를 부른 뒤에 `free()`를 부릅니다.
- 알림 안에서 `free()`를 부르면 wasm-bindgen이 "attempted to take ownership of Rust value while it was borrowed"를 던지지만 풀기는 이뤄집니다. 바깥의 호출이 끝나면 엔진이 풀리고, 그 뒤의 호출은 위와 같은 wasm-bindgen의 `Error`입니다.
- 받는 값은 엔진을 빌리기 전에 모두 읽습니다. 읽는 동안 JS가 던지면 빌림이 남지 않게 하려는 것입니다.
- `state`와 `cube`는 엔진의 값을 JSON 호환 모드로 바꾼 것입니다. 바인딩에 사본 타입을 두지 않으려고 `EngineState`(`matrix-engine`)와 `CubeModel`(`matrix-view`)이 `Serialize`와 feature `ts`의 `ts_rs::TS`를 가집니다. 화면 모델의 축 목록과 정면의 가로, 세로는 직렬화되도록 만들 때 정해 필드로 둡니다.
- `CubeModel`의 자리와 길이는 `CELL`(20) 단위의 정수입니다. 칸의 모양(`look`)은 `{ shape: "empty" }` 또는 `{ shape: "block", tone }`입니다.
- 선언은 `crates/wasm/src/cube.d.ts`에 커밋하고 feature `cube`일 때만 패키지의 `.d.ts`에 넣습니다. `types.d.ts`와 같은 테스트가 어긋남을 잡습니다.
- 3D에 붙이는 `attach`와 떼는 `dispose`는 아래 "렌더러"의 "붙이기와 떼기"에 있습니다(#125).
- `test/selection.test.mjs`가 칸 고르기, 같은 칸, 지우기, 거절, 계좌 변경 때 지워지는 알림을 계약 사례의 고정 데이터로 확인합니다(#119).
- `test/view.test.mjs`가 보기 바꾸기, 되돌리기, 계좌 변경 때 전체로 돌아가는 알림, 단면의 값과 상황을 확인합니다(#118). 상황은 값이 바뀌는 항목이 있는 계약 사례의 고정 데이터로 확인합니다.
- `test/engine.test.mjs`가 만들기, 계좌 바꾸기, 알림, 멈추기, 던지는 알림, 알림 안의 호출, 없애기, 화면 모델을, `test/builds.test.mjs`가 두 진입점의 내보내기를, `test/types.test.mjs`가 `.` 진입점의 선언을 확인합니다. 엔진의 테스트는 저장소의 `data/`를 넘깁니다.

## 렌더러

이슈 [#124](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/124)에서 정했습니다. 화면 모델을 무엇으로, 어떻게 그릴지입니다. 그리는 규칙은 [DISPLAY.md](../view/DISPLAY.md)가 정하고, 이 절은 `matrix-render`가 그 규칙을 무엇으로 구현할지만 정합니다. 렌더러를 만드는 일은 #125부터의 이슈가 합니다.

### 결정

| 항목 | 결정 |
|---|---|
| 그리는 방법 | `web-sys`로 WebGL2를 직접 부름. 3D 라이브러리와 `wgpu`를 쓰지 않음 |
| 받치는 브라우저 | WebGL2가 있는 브라우저. WebGPU는 쓰지 않음 |
| 블록 | 렌더러가 둥근 모서리 상자의 mesh를 한 번 만들고 칸마다 인스턴스로 그림. 고정된 빛, 카메라에서 오는 빛, 주변광(선형 공간) |
| 글자 | 브라우저의 2D canvas에 `fill_text`로 그려 WebGL2 텍스처로 올림. 글꼴을 담지 않음 |
| 흐린 블록 | 불투명한 블록을 먼저 그리고, 흐린 블록을 카메라에서 먼 것부터 깊이를 쓰지 않고 섞어 그림 |
| 윤곽선 | 블록보다 조금 큰 상자의 열두 모서리를 1픽셀 선(`Gl::LINES`)으로 그림. TypeScript 엔진의 `LineSegments`와 같음 |
| 화면 좌표에서 칸 찾기 | 화면 좌표에서 광선을 만들어 칸의 상자와의 교차를 CPU에서 계산 |
| 3D를 쓸 수 없음 | `getContext("webgl2")`가 `null`이면 붙이기의 결과 값으로 알림. 던지지 않음 |
| 그리기 trait | 위 "포트와 DI"의 `Scene` 그대로. 렌더러가 받는 것은 화면 모델과 두 값(`auto_rotate`, `front_locked`)뿐 |
| 색의 값 | `matrix-render`의 `src/palette.rs` 한 곳. 값은 TypeScript 엔진과 같음(#195) |
| 화면 없이 테스트 | 브라우저를 부르지 않는 계산 전부. 네이티브 `cargo test` |
| 눈으로 보는 확인 | `engines/rust/check/`의 확인 페이지. 루트의 `vite`로 띄움. `pnpm test`에 들지 않음 |

### 후보를 시험한 결과

후보마다 같은 장면을 그리는 시험 crate를 만들어 쟀습니다. 시험 crate는 저장소에 넣지 않았습니다.

- 장면: 10 × 8 × 5 격자의 블록 400개. 블록은 크기 0.8, 모서리 반지름 0.1의 둥근 상자이고 방향광 하나와 주변광으로 비춤. 색 넷, 한 x 줄의 블록 40개는 불투명도 0.25로 흐리게, 블록 하나에 윤곽선, 비스듬히 보는 고정 카메라 하나, 640 × 480 canvas, 한 프레임.
- 환경: macOS(arm64), rustc 1.100.1, wasm-bindgen 0.2.130, wasm-pack 0.15.1(`wasm-pack build --release --target web`, wasm-opt 기본 설정), `[profile.release]`는 `opt-level = "z"`, `lto = true`, `codegen-units = 1`. 화면 확인은 Chrome 158의 `--headless=new`로 찍은 스크린샷.
- 코드의 줄 수는 빈 줄과 `//`로 시작하는 줄을 뺀 수(`grep -vE '^\s*$|^\s*//' | wc -l`)입니다.

| 후보 | Rust 줄 수 | 셰이더 줄 수 | wasm | wasm(gzip -9) | JS glue | 필요한 것 | 그림 |
|---|---|---|---|---|---|---|---|
| A. `web-sys`로 WebGL2 | 305 | 43(GLSL) | 33,464바이트 | 15,551바이트 | 20,888바이트 | WebGL2 | 장면과 한글 글자가 보임 |
| B. `wgpu` 30.0.2, WebGPU만 | 242 | 36(WGSL) | 94,242바이트 | 40,511바이트 | 49,385바이트 | WebGPU | 장면이 보임 |
| B'. `wgpu` 30.0.2, feature `webgl` | 242 | 36(WGSL) | 1,788,442바이트 | 706,394바이트 | 107,102바이트 | WebGPU, 없으면 WebGL2 | 두 길 모두 장면이 보임 |
| C. `three-d` 0.19.0 | 128 | 0 | 201,748바이트 | 81,223바이트 | 42,745바이트 | WebGL2 | 장면이 보임 |

- A의 305줄에는 손으로 쓴 행렬 계산(49줄)과 둥근 상자 mesh(51줄)가 들어 있습니다. A만 한글 글자("계좌 세금 상품")를 2D canvas에서 텍스처로 올려 그렸고, 스크린샷에서 또렷이 읽혔습니다.
- B'는 WebGL2로 그리기 위해 `wgpu-core`, GL 백엔드, 셰이더 변환기 `naga`를 wasm에 넣습니다. WebGL2 길에서는 sRGB 표면 형식을 고르면 색이 바랬고, sRGB가 아닌 형식을 고르자 WebGPU 길과 같아졌습니다.
- C에는 둥근 상자가 없어 mesh를 직접 만들었습니다(128줄 가운데 약 45줄). 윤곽선도 없어 뒤집은 껍질로 그렸습니다. 글자는 글꼴 파일의 글리프를 삼각형으로 바꾸는 feature `text`가 있고, 한글을 그리려면 한글 글꼴(수 MB)을 담거나 받아야 합니다. 1.0 전이고 0.18.2(2025-01-30)에서 0.19.0(2026-04-17)으로 올라왔습니다.
- 셋 모두 3D를 쓸 수 없는 경우를 시험했습니다. 이미 2D 문맥을 가진 canvas를 넘기거나 `navigator.gpu`와 `getContext`를 감춰, panic 없이 오류 값이 나오는 것을 확인했습니다. 실제로 WebGL2가 꺼진 브라우저에서 시험하지는 않았습니다.
- 재지 않은 것: 프레임 시간, Chrome 밖의 브라우저, 고해상도 화면, 창 크기 바꾸기.

### 왜 WebGL2를 직접 부르는가

- **wasm이 가장 작습니다.** 같은 장면에서 C의 6분의 1, B의 3분의 1입니다. 조회만 쓰는 쪽은 렌더러를 받지 않지만(위 "조회만 쓰는 빌드"), 3D를 쓰는 쪽은 이 크기를 모두 받습니다.
- **WebGPU가 필요하지 않습니다.** B는 WebGPU만으로는 WebGPU가 없는 브라우저에서 그리지 못하고, WebGL2로 물러서려면 wasm이 1.7MB 늘어납니다. 큐브에는 컴퓨트 셰이더나 저장 버퍼가 필요하지 않아 WebGL2로 충분합니다.
- **라이브러리가 대신하는 일이 적습니다.** 이 화면에 필요한 것 가운데 둥근 블록, 윤곽선, 한글 글자, 칸 찾기, 시점과 움직임은 C도 주지 않아 직접 만듭니다. C가 덜어 주는 것은 WebGL2 호출과 행렬 계산인데, A에서 그것은 WebGL2를 부르고 장면을 짜는 `lib.rs`(205줄)와 행렬 계산(49줄)이었습니다. 그 대가로 wasm이 168KB 늘고 1.0 전 라이브러리의 API 변경을 따라가야 합니다.
- **직접 만든 계산은 화면 없이 테스트됩니다.** 행렬, mesh, 광선 교차를 렌더러의 순수 함수로 두면 네이티브 `cargo test`가 확인합니다. 라이브러리 안의 계산은 그 테스트에 들어오지 않습니다.
- 코드는 가장 많습니다. A는 C보다 Rust가 177줄, 셰이더가 43줄 많습니다. WebGL2 호출은 아래 "모듈"의 `gl` 하나에 모아, 늘어난 코드가 렌더러 전체에 퍼지지 않게 합니다.

### 글자

- 축의 제목, 정면의 칸 글자와 이름은 브라우저의 2D canvas에 그려 텍스처로 올립니다. 브라우저의 글꼴이 한글을 그리므로 wasm에 글꼴을 담지 않습니다. A에서 한글이 또렷이 읽혔습니다.
- 글자의 크기 재기는 2D canvas의 `measureText`이고, 위 "포트와 DI"의 표대로 글자를 맞추는 순수 함수에 함수 인자로 넘깁니다. 테스트는 재는 함수를 바꿔 끼웁니다.
- 글자는 카메라를 보는 사각형에 그립니다. 고해상도 화면에서 흐리지 않도록 텍스처는 `devicePixelRatio`를 곱한 크기로 만듭니다. 이것은 #127에서 확인합니다.
- 검토한 대안:
  - **글꼴의 글리프를 mesh로 바꾸기(C의 `text`), SDF 글꼴 아틀라스.** 한글 글꼴을 wasm이나 자산으로 담아야 합니다. 한글은 글자 수가 많아 아틀라스가 크고, 글꼴의 라이선스가 따라옵니다.
  - **canvas 위에 HTML 요소를 겹치기.** 글자가 가장 또렷하고 줄바꿈과 접근성을 브라우저가 맡습니다. 다만 블록 뒤에 가려지는 일, 깊이의 차례, 움직임 안에서 옅어지는 일을 3D와 따로 맞춰야 하고, 그리는 길이 둘이 됩니다. 정면의 칸 글자(#136)는 칸의 면과 함께 움직여야 해서 택하지 않았습니다.

### 흐린 블록과 윤곽선

- 한 프레임은 불투명한 블록, 가리킨 칸의 윤곽선, 칸 글자와 축, 흐린 블록, 고른 칸의 윤곽선의 차례로 그립니다. 고른 칸의 윤곽선은 TypeScript 엔진의 `renderOrder` 2처럼 흐린 블록 위에 또렷하게 보입니다(#199의 코드 리뷰). 흐린 블록은 깊이를 쓰지 않고 섞습니다. 흐린 블록끼리 겹치는 차례가 시점마다 맞도록 카메라에서 먼 것부터 그립니다. 이 정렬은 순수 함수로 두고 테스트합니다. 시험에서는 정렬하지 않았고, 흐린 블록이 한 줄뿐이라 차이가 보이지 않았습니다.
- 윤곽선은 블록보다 조금 큰 상자의 열두 모서리를 1픽셀 선으로 그린 것입니다. `axes::outlined`가 선의 점을 만들고, 틀과 막대와 같은 `gl::Strokes`의 `lines`가 깊이 검사를 하며 그립니다. 그래서 다른 블록 뒤의 선은 가려집니다. 블록이 있든 없든 같은 상자이므로, 블록이 없는 고른 칸도 같은 방법으로 그립니다. 가리킨 칸과 고른 칸은 상자의 크기, 개수, 색으로 구분합니다(DISPLAY.md "칸 고르기").
- #199 전에는 뒤집은 껍질(블록을 키워 뒷면만 한 색으로 그림)과, 블록이 없는 칸에는 시선을 가로지르는 띠를 썼습니다. 껍질은 선보다 굵게 보여 TypeScript 엔진과 모습이 달랐습니다. 두 엔진의 모습을 맞추려고 TypeScript 엔진과 같은 1픽셀 선으로 바꿨습니다. WebGL2의 선은 굵기가 1픽셀로 고정되는 구현이 많은데, TypeScript 엔진도 같은 WebGL2 선을 쓰므로 두 엔진은 같은 굵기입니다.

### 화면 좌표에서 칸 찾기

- 화면 좌표와 카메라에서 광선을 만들고, 그릴 수 있는 칸의 상자와 만나는지를 CPU에서 계산합니다(슬랩 방법). 블록이 있는 칸 가운데 광선이 처음 만나는 칸이 답입니다. 그 칸이 흐린 칸이면 아무것도 고르지 않습니다. 흐린 블록과 그 뒤에 비치는 블록을 모두 고르지 않는다는 DISPLAY.md "칸 고르기"의 규칙입니다.
- 칸은 수백 개라 프레임마다 모두 보아도 됩니다. 순수 함수라 화면 없이 테스트합니다.
- 검토한 대안: GPU에서 칸마다 다른 색으로 그려 픽셀을 읽기. 그리기가 한 번 더 들고, 픽셀을 읽을 때 GPU를 기다리며, 테스트에 GPU가 필요합니다.

### 3D를 쓸 수 없음

- 붙일 때 `getContext("webgl2")`가 `null`이면 붙이기의 결과 값으로 알립니다. 엔진의 나머지(상태, 표의 값)는 그대로 쓸 수 있습니다. 결과 값의 모양은 #125에서 정합니다.
- 그리는 중에 문맥을 잃는 일(`webglcontextlost`)도 같은 길로 알립니다. 다시 얻는 일(`webglcontextrestored`)을 받칠지는 #125에서 정합니다.

### 그리기 trait

- 위 "포트와 DI"의 `Scene`을 그대로 씁니다. `apply`가 화면 모델과 `auto_rotate`, `front_locked`를 받고, `reset_camera`는 명령입니다. 그리는 쪽이 알리는 것은 `SceneEvent`(누른 칸과 가리킨 칸)입니다. 시험한 세 후보 모두 이 입력만으로 장면을 그렸고, WebGL2를 고른 것이 trait의 모양을 바꾸지 않습니다.
- 렌더러는 조회도 엔진의 상태도 읽지 않습니다. 자리, 모양, 흐림, 글자, 시점은 모두 화면 모델에 있습니다.
- 검토한 대안:
  - **렌더러가 엔진을 받아 상태를 읽기.** 상태를 해석하는 곳이 둘이 됩니다. 위 "crate"의 `render`가 `query`를 쓰지 않는 것과 같은 이유입니다.
  - **블록, 틀, 글자마다 trait를 두기.** 구현이 하나씩뿐이고 바꿔 끼울 일이 없습니다. 위 "포트와 DI"의 trait를 더하는 기준에 맞지 않습니다.

### 모듈

`matrix-render` 안은 모듈마다 아는 것 하나로 나눕니다. 브라우저를 부르는 모듈과 계산만 하는 모듈을 나누는 것이 기준입니다. 계산만 하는 모듈은 `web-sys`를 쓰지 않아 네이티브 `cargo test`로 테스트됩니다.

| 모듈 | 아는 것 | 브라우저 |
|---|---|---|
| `gl` | WebGL2 문맥, 버퍼, 셰이더, 그리기 호출. WebGL2를 부르는 곳은 여기뿐 | 부름 |
| `text` | 2D canvas에 글자를 써 텍스처로 올릴 canvas를 만듦, 글자 재기. 텍스처로 올리는 일은 `gl` | 부름 |
| `scene` | `Scene`의 구현. 아래 모듈을 이어 한 프레임을 만들고 canvas의 이벤트를 받음 | 부름 |
| `mesh` | 둥근 상자와 블록의 정점과 법선 | 계산만 |
| `instances` | 화면 모델에서 칸마다 그릴 자리, 색, 흐림, 윤곽선과 그리는 차례 | 계산만 |
| `camera` | 시점, 투영, 화면에 맞추기, 돌리기 | 계산만 |
| `motion` | 앞의 모델과 다음 모델 사이의 움직임 | 계산만 |
| `pick` | 광선과 칸의 상자의 교차 | 계산만 |
| `fit` | 글자를 칸과 자리에 맞추기 | 계산만 |
| `palette` | 색의 값과 테마, 블록 위의 글자색과 테두리 | 계산만 |
| `appearance` | 테마와 배경의 값과 그 이름 | 계산만 |
| `axes` | 틀의 모서리, 축이 만나는 꼭짓점 고르기, 틀의 관, 막대, 구, 빛무리의 자료 | 계산만 |
| `light` | TypeScript 엔진의 장면과 같은 빛, 재질, 방, 톤 매핑으로 면이 보이는 색 | 계산만 |
| `canvas` | CSS 크기와 픽셀 비율에서 그리는 버퍼의 크기 | 계산만 |
| `gesture` | 포인터를 돌리기와 확대(가운데 버튼, 두 손가락)로, 휠을 확대 배율로 바꿈. 누름과 끌기를 가름 | 계산만 |
| `spin` | 프레임 사이의 시간에서 자동 회전의 각 | 계산만 |

- 이 표는 시작점입니다. 모듈을 나누거나 합치는 일은 그 일을 하는 이슈에서 하고 이 표를 함께 고칩니다.
- 계산만 하는 모듈이 브라우저를 부르지 않는다는 규칙은 아래 "검사"의 구조 검사가 지킵니다(#126). 브라우저를 부르는 모듈은 이 표에서 "부름"인 `gl`, `text`, `scene`과 `lib`뿐이고, 그 밖의 모듈은 모두 계산만 하는 모듈로 셉니다. 새 모듈은 따로 적지 않아도 검사를 받습니다. 하위 디렉터리의 파일(`camera/fit.rs`)은 맨 위 모듈(`camera`)의 것으로 셉니다.
- 검토한 대안: 그리는 대상(블록, 틀과 축, 글자)마다 모듈을 두기. 이슈의 경계와 맞지만, 한 모듈 안에 WebGL2 호출과 계산이 섞여 계산을 화면 없이 테스트하기 어렵습니다. 대상마다의 차이는 `instances`, `camera`, `fit` 같은 계산 모듈의 함수로 나눕니다.

### 색의 값

- 색의 값은 `src/palette.rs` 한 곳에 둡니다. 화면 모델은 색의 이름(`Tone`)만 가지고(위 "큐브의 화면 모델"), 이름에서 값으로 바꾸는 일은 렌더러만 합니다.
- DISPLAY.md의 뜻을 따릅니다. 상태마다 색이 하나입니다. 값은 TypeScript 엔진의 `TONE_COLOR`와 같습니다(#195). 값 있음 `#56B4E9`, 비과세 `#009E73`, 과세이연 `#E69F00`, 거래 가능 `#9AA5B1`, 정부안 `#CC79A7`입니다. 값을 TypeScript 엔진의 파일에서 읽지 않고 `palette.rs`에 같은 값을 적습니다. 테마에 따라 달라지는 값(채운 배경의 색, 글자와 선의 색)은 아래 "테마와 배경"에 있습니다. 블록의 색은 테마에 따라 바뀌지 않습니다.
- #126에서는 TypeScript 엔진의 값을 가져오지 않고 이 엔진에서 따로 골랐습니다. Okabe-Ito 색 가운데 보통의 색각과 제1, 제2, 제3 색맹(Machado 외 2009, 정도 1.0)에서 가장 가까운 두 색의 OKLab 거리가 가장 큰 다섯(하늘색, 노랑, 주황, 파랑, 주홍, 가장 가까운 거리 0.131)이었고, 모든 두 색이 0.1 이상인지 테스트했습니다. #194에서 TypeScript 엔진을 기준으로 삼기로 해 그 값으로 바꿨습니다.
- TypeScript 엔진의 색은 그 테스트의 0.1을 넘지 못합니다. 0.1 아래인 쌍은 열입니다. 가장 가까운 것은 제2 색맹에서 거래 가능과 정부안(0.033)이고, 비과세와 정부안(제2 색맹 0.076), 값 있음과 거래 가능(제1 색맹 0.082, 보통 0.098)이 뒤따릅니다. 사용자가 TypeScript 엔진의 색을 따르기로 정해 그 테스트를 같은 값의 테스트로 바꿨습니다(#195). DISPLAY.md "칸의 모양과 색"이 상태를 색만으로 전하지 않고 2D 표의 글자가 함께 전한다고 정했으므로 색이 가까워도 상태를 잃지는 않습니다. 색각에서 더 멀리 떨어진 색으로 바꾸려면 두 엔진을 함께 바꿉니다. 고른 칸의 빨간 윤곽선(`palette::selected`)은 새 색과 더 멀어졌습니다. 같은 방법으로 재면 가장 가까운 것이 제2 색맹에서 어두운 테마의 빨강과 과세이연(0.097)이고, 바꾸기 전에는 정부안(주홍)과 0.040이었습니다. 윤곽선은 굵기로도 블록과 구분됩니다(#206의 리뷰). 밝기도 고르게 떨어져 있지 않습니다. OKLab 밝기는 값 있음 0.735, 비과세 0.620, 과세이연 0.753, 거래 가능 0.717, 정부안 0.679라, 값 있음, 과세이연, 거래 가능은 회색으로 보면 0.04 안에 모입니다. 제2 색맹에서 가장 가까운 거래 가능과 정부안도 밝기가 0.038만 달라, 색과 밝기가 모두 가깝습니다(#207).
- `tests/palette.rs`가 색의 이름마다 sRGB 범위 안의 값이 있음과, 그 값이 TypeScript 엔진의 값과 같음을 확인합니다. 색의 이름을 빠짐없이 다루는 것은 `palette::color`의 `match`가 지킵니다. 이름이 늘면 컴파일되지 않고, 테스트의 이름 목록도 같은 `match`로 막혀 있어 함께 고쳐야 합니다. 두 엔진의 파일을 함께 읽어 값을 견주는 검사는 두지 않았습니다. Rust 소스의 값을 글자로 찾아 읽어야 해서, 값의 적는 방식이 바뀌면 검사가 틀립니다. #56부터는 `tests/parity/api.test.mjs`가 두 엔진의 공개 `colors`를 불러 값을 견줍니다. 소스를 읽지 않고 내보낸 값을 견주므로 위의 걱정이 없습니다.
- 검토한 대안: 화면 모델에 색의 값을 담기. 모델이 테마와 배경을 알아야 하고, 같은 모델을 다른 테마로 그릴 수 없습니다. 위 "큐브의 화면 모델"이 색의 이름만 담기로 한 것과 같은 이유입니다.

### 테스트와 확인 페이지

- 화면 없이 테스트하는 것: 위 표의 계산만 하는 모듈 전부. 칸의 자리와 그리는 차례, 시점과 화면에 맞추기, 축이 만나는 꼭짓점 고르기, 움직임과 시간, 광선과 상자의 교차, 글자 맞추기, 색의 대비입니다. 네이티브 `cargo test -p matrix-render`입니다.
- 브라우저에서 눈으로 보는 것: 실제로 그려진 모양, 색, 글자, 움직임의 느낌, 터치와 마우스 조작. `engines/rust/check/`의 확인 페이지에서 봅니다. 확인 페이지는 루트의 `data/`를 읽어 엔진에 넘기고, 루트 devDependencies의 `vite`로 띄웁니다. TypeScript 엔진의 `check/`와 같은 역할이고, 예제(#56)가 아닙니다. 확인 페이지는 #125에서 만듭니다.
- 브라우저 안의 자동 검사(화면 없는 Chrome의 스크린샷 비교 따위)는 지금 두지 않습니다. 그림이 맞는지는 대부분 눈으로 판단하는 일이고, 맞아야 하는 계산은 위의 순수 함수가 확인합니다. 스크린샷 비교는 GPU와 글꼴에 따라 픽셀이 달라질 것으로 예상하지만 재 보지 않았습니다. 렌더러가 생긴 뒤 필요하면 다시 봅니다.

### 붙이기와 떼기

이슈 [#125](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/125)에서 `matrix-render` crate를 만들었습니다. #125에서는 canvas의 WebGL2 문맥을 얻어 배경을 투명하게 지우는 데까지였고, 그리는 일과 모습은 아래의 절들이 더했습니다.

```js
const result = engine.attach(canvas, appearance); // { ok: true } 또는 { ok: false, reason: 'webgl_unavailable' }. appearance는 #130
engine.dispose();                     // 그리기만 뗌. 엔진은 그대로(#204 전에는 detach)
```

- `matrix-render`는 `attach(&HtmlCanvasElement, Appearance) -> Result<Result<WebGlScene, Unavailable>, JsValue>`를 내보입니다(모습은 #130). 바깥 `Err`는 `getContext`가 던진 것입니다. `WebGlScene`이 `Scene`을 구현하고 그릴 때마다 모습의 배경으로 지운 뒤 블록을 그립니다(아래 "테마와 배경"). WebGL2를 부르는 곳은 `src/gl.rs`뿐입니다.
- `getContext("webgl2")`가 `null`이거나 이미 잃은 문맥이면 `Unavailable::WebGl2`이고 JS에는 `reason: 'webgl_unavailable'`로 갑니다. 받은 문맥은 `instanceof WebGL2RenderingContext`로 확인하지 않습니다. `getContext("webgl2")`는 WebGL2 문맥이나 `null`만 돌려주고, `instanceof`는 iframe 같은 다른 realm의 문맥에서 거짓이기 때문입니다. Chrome 158(화면 없음)에서 iframe 안의 canvas가 `{ ok: true }`로 붙는 것을 확인했습니다. 이름은 TypeScript 엔진의 `AttachResult`와 같습니다.
- `matrix-wasm`의 `attach`는 canvas와 모습을 검사한 뒤 앞의 `Scene`을 떼고 새 문맥을 얻습니다. 잘못된 canvas나 모습은 떼기 전에 거절하므로 앞의 것이 그대로입니다(#130). 문맥을 얻지 못하면 앞의 것은 떼어진 채입니다. 한 엔진이 canvas 둘에 그리지 않습니다. `getContext`를 부르는 동안 엔진을 빌려 두지 않습니다.
- `getContext`가 던지면(예: `transferControlToOffscreen()`한 canvas의 `InvalidStateError`) 그 예외를 그대로 던집니다. GPU가 없는 것이 아니라 부르는 쪽이 고칠 일이기 때문입니다. 앞의 `Scene`은 이미 떼어진 채입니다.
- canvas는 `getContext` 함수를 가진 객체인지만 봅니다. `instanceof HTMLCanvasElement`를 보지 않으므로 다른 realm의 canvas와 테스트의 가짜 canvas도 받습니다.
- 떼면 엔진이 `Scene`을 버리고, `Drop`이 그리기에 쓴 자원을 풉니다. #126부터는 블록의 버퍼, vertex array, program입니다. 그리기 문맥은 canvas의 것이라 버리지 않습니다. 브라우저는 같은 canvas에 같은 문맥을 돌려주므로 다시 붙여도 문맥이 늘지 않습니다. 확인 페이지와 같은 서버에 띄운 임시 페이지에서 Chrome 158(화면 없음)으로 붙이고 떼기를 500번 되풀이하니, 결과는 모두 `{ ok: true }`였고 문맥은 하나였으며 잃지 않았습니다.
- 그리는 중에 문맥을 잃는 일(`webglcontextlost`)은 지금 알리지 않고, 다시 얻는 일(`webglcontextrestored`)도 받치지 않습니다. 잃은 뒤 다시 붙이면 `webgl_unavailable`입니다. 붙이기는 그 자리에서 결과를 돌려주므로 나중에 잃는 일을 같은 값으로 알릴 수 없고, 알리려면 엔진에 알림의 길이 하나 더 생깁니다. 그리는 자원이 생기는 #126 뒤에 필요해지면 다시 정합니다. TypeScript 엔진도 문맥을 잃는 일을 다루지 않습니다.
- 계산만 하는 모듈이 브라우저를 부르지 않는다는 규칙은 #126에서 구조 검사로 옮겼습니다. 아래 "검사"입니다.
- 테스트: `crates/engine/tests/scene.rs`가 떼면 그리지 않고 `Scene`이 버려지는 것을, `test/attach.test.mjs`가 `getContext`가 `null`인 가짜 canvas로 `webgl_unavailable`, 붙이지 못한 엔진의 나머지, 잘못된 canvas, `dispose`를 확인합니다. 성공하는 길은 브라우저에서만 돌므로 확인 페이지로 봅니다.

확인 페이지는 `engines/rust/check/`입니다. 저장소 루트에서 `pnpm run check:rust`가 패키지를 빌드하고 Vite로 띄웁니다. 페이지는 패키지의 공개 이름(`@gzupark/matrix-engine-rust`, `./data`)으로만 가져오고, `vite.config.mjs`가 그 이름을 `target/package`로 잇습니다. 보는 사람의 지역 날짜로 엔진을 만들어 canvas에 붙이고, 결과와 3D를 쓸 수 없는 이유를 글로 보입니다. 시작하지 못하면(데이터, 엔진, canvas의 오류) 오류의 이름과 문제를 글로 보입니다. 조작 UI는 아래 "블록 그리기"의 계좌 체크박스, "시점 맞춤과 canvas 크기"의 canvas 고르기, "돌리기, 확대, 시점 초기화"의 시점 초기화 버튼, "필요할 때만 그리기와 자동 회전"의 자동 회전 체크박스, "단면 분리 그리기"의 단면 고르기와 되돌리기입니다.

#205부터 확인 페이지는 TypeScript 확인 페이지(`engines/typescript/check/`)와 같은 구성입니다. 두 엔진을 같은 창에 나란히 띄워 견주기 위해서입니다.

- **같은 URL 인자.** 두 페이지가 `?date=`, `?theme=light`, `?background=filled`, `?backdrop=stripes`, `?view=slice|front&axis=account|product|metric&id=<자리>`를 같은 뜻으로 읽습니다. 엔진이 받지 않는 `?date=`는 오늘로 보고 그 사실을 조작 줄에 씁니다. 테마와 배경은 처음 한 번 붙일 때 정하고, 페이지에서 바꾸는 선택 상자는 없습니다.
- **같은 배치.** 조작 줄, canvas가 든 무대, 단면의 표, 선택한 칸, 범례의 배치와 CSS가 같습니다. 그래서 같은 창 크기에서 canvas의 CSS 크기가 같습니다. 창이 1100픽셀 이상이면 표가 무대의 오른쪽에, 그보다 좁으면 아래에 놓입니다.
- **같은 글.** 범례(톤의 이름과 색), 단면의 표(각주 번호, 각주, 고른 칸의 테두리), 선택한 칸(이름과 `createView`의 `display` 값)이 같은 글로 나옵니다. 표의 칸을 누르면 그 칸을 고르고, 엔진이 받지 않는 칸은 선택을 그대로 둡니다.
- **색.** 범례의 톤 색과 고른 칸의 테두리 색은 `colors(theme)`에서 얻습니다(#56). 그 전에는 페이지에 렌더러와 같은 값을 적었습니다.
- **Rust 페이지에만 있는 것.** 무대 왼쪽 위의 작은 상자에 붙인 결과(`attached` 또는 쓸 수 없는 이유, `data-result`에 `attach`의 결과), `?canvas=` 고르기, "블록 없는 칸 고르기"와 "선택 지우기" 버튼이 있습니다. 상자는 무대 위에 떠 있어 canvas의 크기를 바꾸지 않고, 링크와 버튼 밖의 입력은 canvas로 넘겨 그 자리에서도 끌고 고를 수 있습니다. 3D를 쓸 수 없다는 안내보다 위에 있어 그때도 누를 수 있습니다. 계좌를 바꾸지 못하거나 고르지 못하면 그 이유를 붙인 결과 아래 줄에 쓰고, 다음 조작에서 지웁니다. 엔진이 계좌 변경을 받지 않으면 체크박스는 엔진의 계좌로 돌아갑니다. 붙이다 던지면 `붙이지 못함: <이유>`를 쓰고 나머지 조작은 그대로 잇습니다.

두 페이지를 같은 인자로 여는 방법입니다. 두 서버의 포트를 다르게 띄웁니다.

```sh
pnpm run check:rust                                     # Rust, http://localhost:5173/
(cd engines/typescript && npx vite --port 5174)         # TypeScript, http://localhost:5174/
```

그리고 두 주소에 같은 인자를 붙여 같은 크기의 창에 엽니다. 예: `?date=2026-01-01&theme=light&view=front&axis=account&id=general`.

ego lite(Chromium, 1280 × 800)에서 인자 없음, 밝은 테마와 채운 배경과 줄무늬와 계좌의 정면, 틀린 날짜와 상품의 단면, 항목의 단면의 네 경우를 두 페이지로 열어 날짜 안내, 테마, 고른 칸 테두리 색, canvas의 CSS 크기, 범례의 글과 색, 보기 조작의 값, 표의 글, 선택한 칸의 글이 모두 같음을 보았습니다. 표의 첫 칸을 누른 뒤의 선택한 칸 글과 테두리를 친 칸도 같았습니다. 900 × 700에서도 canvas의 CSS 크기가 같았습니다. Chrome 158(화면 없음)에서 `attached`가, `--disable-3d-apis`로 3D를 끄면 `3D 를 쓸 수 없음: webgl_unavailable`이 나오는 것을 확인했습니다.

### 블록 그리기

이슈 [#126](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/126)에서 전체 보기의 블록을 고정된 시점에서 그렸습니다.

- `mesh::rounded_box`가 둥근 모서리 상자의 정점, 법선, 삼각형을 만듭니다. 면마다 격자를 두고 격자의 점을 둥근 면 위로 옮깁니다. 모서리 근처 격자의 선은 반지름을 나눈 수만큼 같은 간격이라, 모서리를 도는 단계의 tangent가 고릅니다. Three.js의 `RoundedBoxGeometry`와 같습니다. 붙일 때 한 번 만들어 올립니다. 블록은 칸의 0.8, 모서리 반지름은 칸의 0.07, 모서리의 반을 도는 단계는 셋이고 `mesh::block`에 있습니다. TypeScript 엔진의 `RoundedBoxGeometry(0.8, 0.8, 0.8, 3, 0.07)`과 같은 모양입니다. #196 전에는 반지름 0.1, 단계 넷이었습니다.
- `instances::blocks`가 칸마다의 자리와 모양을 받아 그릴 블록(자리, 색의 이름)을 칸의 차례로 줍니다. 비어 있는 칸은 블록이 없습니다. 자리는 `matrix_view::CELL`로 나눈 칸 단위입니다. 화면 모델을 통째로 받지 않고 칸의 자리와 모양을 받는 것은, 테스트에서 화면 모델을 만들려면 `matrix-query`가 필요한데 `matrix-render`는 위 "crate"의 표대로 `query`에 의존하지 않고 개발 의존도 막히기 때문입니다. 모델에서 자리와 모양을 꺼내는 한 줄은 `scene`에 있습니다.
- 시점은 #126에서 블록을 감싸는 구를 담는 고정된 시점(`camera::fixed`)이었고, #127에서 아래 "시점 맞춤과 canvas 크기"의 `camera::fit`으로 바꿨습니다.
- `gl::Instanced`가 mesh를 한 번 올리고, `apply`마다 블록의 자리와 색을 인스턴스 버퍼로 올려 `drawElementsInstanced` 한 번으로 그립니다. 블록이 몇 개여도 그리는 호출은 하나입니다. 만들 것(program, vertex array, 버퍼 셋)을 모두 만든 뒤 하나라도 없으면 만든 것을 모두 지우고 `Unavailable::WebGl2`입니다. 그래서 잃은 문맥에 붙이기를 되풀이해도 객체가 쌓이지 않습니다. `test/attach.test.mjs`가 단계마다 실패하는 가짜 문맥으로 확인합니다. #197부터는 막대와 구를 그리는 program, vertex array, 버퍼도 함께 만들고 함께 지웁니다. 같은 파일이 한 종류의 N번째 호출만 실패하는 문맥으로, 블록의 버퍼만 실패하고 막대의 것은 만들어진 경우와 그 반대에도 남는 것이 없음을 확인합니다. 막대의 것을 지우는 줄을 빼면 앞의 경우가 실패하는 것을 보았습니다.
- 빛은 TypeScript 엔진의 장면과 같습니다(#196). 주변광, 세상에 고정된 따뜻한 빛과 차가운 빛, 카메라의 위에서 오는 headlight, 블록을 둘러싼 회색 방의 빛이고, 블록은 Three.js의 `MeshPhysicalMaterial`처럼 거칠기, 금속성, clear coat를 가진 면으로 빛을 받습니다. 결과는 ACES Filmic으로 톤 매핑합니다. 빛과 재질의 값은 `light.rs`에 있고 TypeScript 엔진의 `scene.ts`, `cells.ts`와 같습니다. `light::shade`가 Three.js r187의 `lights_physical_pars_fragment`와 `tonemapping_pars_fragment`를 단계마다 따르고, `gl.rs`의 셰이더가 `shade`를 그대로 따릅니다. 보는 방향은 점마다 카메라에서 그 점으로 잡습니다. 흐린 블록은 TypeScript 엔진의 흐린 재질처럼 반사가 없는 거친 면입니다. 글자와 윤곽선은 톤 매핑하지 않습니다.
- **방의 빛.** Three.js는 `RoomEnvironment`를 PMREM으로 흐려 씁니다. 이 엔진은 그것을 만들지 않고, TypeScript 엔진의 장면에서 PMREM을 256 × 128 방향의 격자로 읽고 이웃한 넷씩 평균해 128 × 64로 구운 표(`src/light/environment.bin`, 반정밀도 64KB)를 씁니다. 표의 네 채널은 흐림 단계 2, 3, 4, 5입니다. 5 위의 단계는 PMREM이 5와 같습니다. 면은 Three.js의 `roughnessToMip`처럼 거칠기 r에서 단계 5r(2 − r)를 골라 두 단계 사이를 섞어 읽습니다(`light::levels`). 모든 방향에서 오는 빛은 단계 5입니다. 방이 회색이라 채널마다 한 값입니다. 셰이더에는 RGBA16F 텍스처로 올립니다. 문맥이 텍스처를 만들지 못하면 블록은 검은 방을 반사하고 그대로 그립니다. 표는 TypeScript 확인 페이지에 잠시 둔 페이지에서 `PMREMGenerator.fromScene(new RoomEnvironment(), 0.04)`의 텍스처를 `textureLod`로 각 방향과 단계에서 float 렌더 타깃에 읽어 만들었습니다. 그 페이지는 커밋하지 않았습니다. 64 × 32 격자는 블록에는 맞았지만 막대가 만나는 구(거칠기 0.3)의 윗면을 위에서 볼 때 화소가 3 어긋났습니다. 극 근처를 격자가 거칠게 나누기 때문입니다. 32 × 16 격자는 블록에서도 어두운 채널에서 화소가 3까지 어긋났고, 구면 조화 함수(차수 6까지)는 14까지 어긋나 쓰지 않았습니다. #196에서는 블록의 두 재질이 읽는 단계(3.08, 2.89, 5)만 구웠고, #197에서 거칠기가 다른 축 막대와 구를 위해 단계마다 굽는 표로 바꿨습니다.
- **DFG 표.** Three.js의 `DFGLUTData.js`(MIT)의 16 × 16 표를 그대로 둡니다(`src/light/dfg.bin`, 반정밀도 1KB). 재질의 거칠기에서 열 사이를 섞은 곡선(`light::curve`)을 셰이더에 uniform으로 넘기고, 셰이더는 그 곡선을 보는 각에서 읽습니다. WebGL이 표를 읽듯 열 사이와 행 사이를 선형으로 잇습니다. 근사식(Karis)이나 직접 적분한 표는 화소가 2에서 3까지 어긋났습니다.
- `tests/light.rs`가 TypeScript 엔진이 그린 화소와 같음을 확인합니다. 다섯 색의 블록을 오른쪽, 위, 앞, 왼쪽 면에서 똑바로 볼 때(빛나는 재질과 흐린 재질)와 처음 카메라의 방향에서 볼 때의 sRGB 값 55개가 모두 1 안에서 같습니다. 기준 값은 TypeScript 엔진의 장면에 모서리 없는 블록 하나를 두고 면의 가운데 화소를 ego lite(Chromium)에서 읽었습니다. 같은 슬라이스의 정면 보기를 두 확인 페이지에서 띄워 스크린샷의 면 화소를 견주면, 값 있음 면이 두 엔진 모두 `(110, 158, 185)`이고 다른 면도 4 안에서 같습니다. 남은 차이는 시점(시야각과 높이)이 달라 면을 보는 각이 다른 데서 오고, 시점은 시점의 하위 이슈에서 맞춥니다.
- #196 전의 빛은 고정된 흰 빛 하나, 카메라에서 오는 빛, 주변광의 확산광이었고 반사와 톤 매핑이 없었습니다(#126, #190). 면의 밝기를 TypeScript 엔진의 화소 밝기(HSV의 V)에 대략 맞춰 고른 값이었습니다.
- 그리는 버퍼의 너비나 높이가 0이면 가로세로 비가 0이나 무한이 됩니다. `camera::fit`이 이런 값을 1로 보아 행렬이 유한합니다.
- 넣을 계좌가 바뀌면 엔진이 새 모델로 `apply`를 부르고 렌더러가 새로 그립니다. 렌더러는 계좌 이름, 축의 크기, 칸의 수를 적지 않고 모델에서 읽습니다.
- 흐린 칸(`dimmed()`)은 #134부터 옅게 그립니다(아래 "단면 분리 그리기"). 전체 보기에는 흐린 칸이 없습니다.
- 확인 페이지에 데이터의 계좌마다 체크박스가 있고, 바꾸면 `setAccounts`를 부릅니다. 던지면 상태 줄에 오류의 이름과 문제를 보입니다. Chrome 158(화면 없음)에서 실제 데이터의 큐브가 그려지고, 일반 위탁계좌를 빼면 그 줄이 없는 큐브로 다시 그려지는 것을 스크린샷으로 확인했습니다.
- `test/attach.test.mjs`의 다른 realm의 가짜 문맥은 그리는 메서드를 가집니다. 붙이면 곧 셰이더와 버퍼를 만들고 그리기 때문입니다.

### 시점 맞춤과 canvas 크기

이슈 [#127](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/127)에서 큐브가 canvas에 잘리지 않게 시점을 맞추고, canvas의 크기를 따라가게 했습니다.

- **맞추는 범위.** `camera::bounds`가 정합니다. 모델의 틀(`frame()`)에 칸마다 블록의 면까지(가운데에서 0.4칸) 감싸는 상자(`Bounds::around`)를 더한 범위입니다. 블록이 없는 칸도 넣습니다. TypeScript 엔진의 `cellExtent`가 모든 칸을 넣기 때문입니다. #200 전에는 블록이 있는 칸만, 칸 전체(0.5칸)로 넣었습니다. 블록만 넣으면 단면 보기에서 빠진 단면의 빈 칸만큼 범위가 달라 큐브가 TypeScript 엔진보다 약 5 CSS 픽셀 아래에 보였습니다(800 × 600 canvas). 틀은 단면을 빼내고 계좌 단위 항목의 줄을 더하기 전에 구하므로, 빠진 칸(가장 바깥 줄에서 2칸)과 계좌 단위 항목의 줄(1.25칸)은 틀(0.6칸) 밖에 있습니다. 그래서 틀만으로 맞추면 단면에서 그 칸이 잘립니다. 틀을 넣는 것은 틀과 축(#131)이 블록보다 바깥에 그려지기 때문입니다. 틀이 없으면(정면, 블록이 없는 큐브) 블록을 감싸는 상자이고, 블록도 없으면 원점의 칸 하나입니다.
- **맞추는 계산.** `Camera::start(aspect, &bounds)`가 상자의 가운데를 (1, 1.45, 1.3) 방향에서 봅니다. 세로 시야각은 50°입니다. 둘 다 TypeScript 엔진의 `START_DIRECTION`, `FOV`와 같습니다(#200). #200 전에는 (1.2, 1.0, 1.6)과 45°였고, 큐브를 더 낮은 곳에서 작게 보았습니다. 꼭짓점마다 화면의 가로, 세로, 깊이 방향의 거리 `x`, `y`, `z`를 구하면, 그 꼭짓점이 화면에 드는 카메라의 거리는 `z + max(|x| / 가로 끝, |y| / 세로 끝)`입니다. 화면의 끝은 반쪽 시야각의 탄젠트입니다. 이 값의 가장 큰 것에 1.05(`MARGIN`)를 곱하고, 1보다 가깝게 두지 않습니다. TypeScript 엔진의 `startView`와 같은 식입니다. #200 전에는 화면의 끝을 반쪽 화면의 0.9(`FILL`)로 두어 약 6% 더 멀었습니다. `tests/camera.rs`가 네 상자와 작은 상자, 세 가로세로 비에서 TypeScript 엔진의 식으로 구한 거리와 같음을 확인합니다.
- **다시 맞추는 때.** 모델이 바뀔 때(`apply`)와 canvas의 크기가 바뀔 때입니다. 계좌를 넣고 빼면 범위가 바뀌어 다시 맞고, 가로세로 비가 바뀌면 같은 범위로 다시 맞습니다. 사용자가 돌린 뒤의 규칙은 아래 "돌리기, 확대, 시점 초기화", 단면과 정면의 시점은 #134, #135입니다.
- **canvas 크기.** `scene`이 canvas를 `ResizeObserver`로 지켜보고, 크기가 바뀌면 그리는 버퍼(`width`, `height`)를 바꾸고 다시 그립니다. 크기는 관찰자가 알리는 content box(`contentRect`, padding을 뺀 소수 크기)와 그 상자의 화면 픽셀 크기(`devicePixelContentBoxSize`)에서 읽고, `canvas::drawing_size`가 버퍼의 크기를 정합니다. 픽셀 비율이 상한 안이면 화면 픽셀 크기를 그대로 써서 버퍼의 픽셀 하나가 화면의 픽셀 하나입니다. 화면 픽셀 크기가 없거나 상한을 넘으면 CSS 크기에 상한까지의 픽셀 비율을 곱합니다. 픽셀 비율의 상한은 2(`MAX_PIXEL_RATIO`)입니다. 2를 넘으면 블록이 더 또렷해지는 정도는 작고, 그릴 픽셀은 비율의 제곱으로 늘어나기 때문입니다. 너비나 높이가 0인 canvas는 그대로 둡니다. 숨긴 채 붙인 canvas는 보일 때 `ResizeObserver`가 크기를 알려 그때 맞춥니다.
- **픽셀 비율만 바뀔 때.** 확대하거나 창을 다른 화면으로 옮기면 CSS 크기는 그대로이고 픽셀 비율만 바뀝니다. 그래서 관찰은 `device-pixel-content-box`로 하여 화면 픽셀 크기가 바뀌면 알림을 받습니다. 이 상자를 받지 않는 브라우저에서는 `observe`가 던지므로 보통의 관찰로 물러서고, 그때는 픽셀 비율만 바뀌는 일을 따라가지 않습니다.
- **CSS 크기가 없는 canvas.** 이런 canvas는 `width`, `height` 속성으로 화면의 크기가 정해지므로, 버퍼를 픽셀 비율만큼 키우면 화면의 크기도 커지고 다시 커지기를 되풀이합니다. 그래서 처음 크기를 얻을 때 속성을 1 바꿔 보고, 계산된 스타일의 `width`나 `height`가 따라 바뀌는 쪽을 그 계산된 크기로 CSS에 고정합니다. 계산된 크기는 canvas의 `box-sizing`대로 padding을 셉니다. CSS로 크기를 정한 canvas는 그대로 두어 담은 영역을 따라갑니다. TypeScript 엔진과 같은 방법입니다.
- **떼면.** 지켜보기를 멈추고, canvas의 `width`, `height` 속성을 붙이기 전의 값으로, 고정한 CSS 크기를 고정하기 전의 인라인 값으로 되돌립니다. canvas는 페이지의 것이므로, 떼고 나서 페이지가 같은 canvas에 2D로 그려도 붙이기 전과 같습니다.
- **지켜볼 수 없을 때.** Node처럼 `window`가 없거나 `ResizeObserver`가 없는 브라우저에서는 지켜보지 않고 속성의 크기로 그립니다. 붙이기는 던지지 않습니다.
- **테스트.** `tests/camera.rs`가 가로로 긴(2), 정사각형(1), 세로로 긴(0.5) 가로세로 비에서 큐브, 넓고 납작한 상자, 높고 가는 상자, 원점에서 떨어진 상자의 꼭짓점이 모두 화면 안에 있음과, 한쪽으로 화면의 0.85 넘게 채움을 확인합니다. 거리를 1.5배나 0.8배로 바꾸면 각각 실패하는 것을 보았습니다. 같은 파일이 맞추는 범위가 틀 밖의 블록을 담음을 확인합니다. `tests/canvas.rs`가 버퍼의 크기, 화면 픽셀 크기, 픽셀 비율의 상한, 반올림, 크기가 없는 canvas, 숫자가 아닌 픽셀 비율을 확인합니다. `test/attach.test.mjs`가 Node의 전역을 창처럼 꾸며 `ResizeObserver`가 없는 브라우저에서 붙음, CSS 크기가 없는 canvas의 버퍼와 고정한 크기, 떼면 canvas가 붙이기 전으로 돌아옴을 확인합니다.
- **확인 페이지.** canvas가 `?canvas=` 없이는 창을 따라가는 CSS 크기이고(#205부터 TypeScript 확인 페이지처럼 무대를 채움. 그 전에는 `width: calc(100% - 16px)`, `height: 70vh`), `?canvas=unstyled`는 CSS 크기가 없으며, `?canvas=hidden`은 숨긴 채 붙였다가 1초 뒤에 보이고, `?canvas=padded`는 `box-sizing: border-box`에 좌우 padding 100px입니다. Chrome 158(화면 없음, 픽셀 비율 2)에서 보았습니다. 창을 따라가는 canvas는 창을 900 × 700, 500 × 900, 700 × 700으로 바꿀 때마다 버퍼가 CSS 크기의 2배로 바뀌었고, 큐브가 잘리지 않았습니다. CSS 크기가 없는 canvas는 640 × 480으로 고정되고 창을 바꿔도 커지지 않았습니다. 숨긴 canvas는 숨긴 동안 버퍼가 속성의 크기 그대로였고, 보인 뒤 CSS 크기의 2배가 되었습니다. padding이 있는 canvas는 버퍼가 content box(684)의 2배인 1368이었고, 그림이 눌리지 않았습니다.
- **확인하지 못한 것.** 픽셀 비율만 바뀌는 경우입니다. 화면 없는 Chrome의 `Emulation.setDeviceMetricsOverride`로 픽셀 비율을 바꾸면 보통의 관찰자도, `device-pixel-content-box` 관찰자도, `matchMedia('(resolution: 2dppx)')`도 알리지 않았고, 화면 픽셀 크기는 에뮬레이션한 비율과 상관없이 실행할 때의 값이었습니다. 그래서 이 경우는 실제 화면에서 보아야 합니다. 단면 보기의 그림은 #134에서 확인 페이지에 단면을 고르는 UI를 더한 뒤 보았습니다(아래 "단면 분리 그리기").

### 돌리기, 확대, 시점 초기화

이슈 [#128](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/128)에서 사용자가 큐브를 끌어서 돌리고, 확대하고, 시점을 처음으로 되돌리게 했습니다.

- **시점의 값.** `camera::Pose`가 시선이 가는 점 `target`, 바로 위에서 내려온 각 `polar`, 세로축을 도는 방위각 `azimuth`(`+z`에서 `+x` 쪽으로), 거리 `distance`입니다. `camera::Camera`가 `Pose`에 사용자가 마지막으로 맞춘 뒤 움직였는지(`moved`)를 더합니다. 시점이 바뀌는 일은 모두 `Camera`를 받아 새 `Camera`를 주는 순수 함수입니다. 렌더러는 `Camera::matrix`로 행렬을 만들 뿐 시점을 따로 셈하지 않습니다.
- **돌리기.** `Camera::dragged(by, height)`입니다. canvas의 높이만큼 끌면 한 바퀴(2π) 돕니다. TypeScript 엔진의 `OrbitControls`와 같습니다(#201). #201 전에는 반 바퀴였습니다. 큐브가 포인터를 따라 돌도록 오른쪽으로 끌면 카메라가 왼쪽으로, 아래로 끌면 위로 갑니다. 위아래는 바로 위나 아래에서 1e-6라디안 앞에서 멈춥니다. TypeScript 엔진의 `OrbitControls`가 멈추는 자리와 같습니다(#200). 그 너머로 가면 시점이 꼭대기를 넘어 큐브가 반대쪽으로 휙 돌기 때문입니다. 그 앞까지는 화면의 오른쪽을 방위각에서 구하므로(`camera::basis`) 수평으로 남고 그림이 뒤집히지 않습니다. `OrbitControls`도 같은 오른쪽을 씁니다. #200 전에는 0.05라디안 앞에서 멈췄습니다. 화면의 위는 늘 `+y`입니다. 방위각은 한 바퀴(`0..2π`) 안으로 감쌉니다. 감싸지 않으면 오래 돌린 뒤 f32의 간격이 커져 작은 끌기가 사라지거나 두 배가 됩니다. 돌리면 `moved`이고, 움직임이 없는 끌기는 시점을 바꾸지 않습니다. 높이는 padding을 넣은 canvas의 CSS 높이(`clientHeight`와 같음)로 잽니다. `OrbitControls`가 `clientHeight`로 나누기 때문입니다(#201의 코드 리뷰). #201 전에는 padding을 뺀 content box의 높이였습니다.
- **확대.** `Camera::zoomed(factor, aspect, bounds, face)`가 거리에 `factor`를 곱합니다. 한도는 TypeScript 엔진의 `limitZoom`과 같습니다(#200). 가까이의 한도는 범위의 반지름(대각선의 절반, 1보다 작지 않음)의 1/2입니다. 그래서 카메라가 블록 사이로 들어갈 수 있습니다. 멀리의 한도는 지금 방향과 가로세로 비에서 맞춘 거리의 3배입니다. 정면 보기(`face`가 있음)에서는 면의 너비와 높이 가운데 큰 것의 1/4과, 정면 시점 거리의 3배입니다. #200 전에는 가까이의 한도가 가장 먼 꼭짓점까지의 1.1배로 약 2.2배 멀었습니다. 한도는 확대할 때마다 지금의 가로세로 비로 구하므로, 크기가 바뀌면 따로 고치지 않아도 새 비의 한도를 씁니다. TypeScript 엔진은 맞출 때의 방향으로 멀리의 한도를 구해 두므로, 돌린 뒤의 멀리의 한도는 두 엔진이 조금 다를 수 있습니다. TypeScript 엔진은 움직임 동안 한도를 풀고 끝나면 다시 겁니다. `OrbitControls`가 움직이는 카메라를 한도로 당기기 때문입니다. 이 엔진은 움직임의 시점에 한도를 대지 않고, 휠과 두 손가락 확대가 움직임을 먼저 끝내므로(`settle`) 같은 일을 따로 하지 않습니다. 돌리거나 비가 바뀌어 카메라가 이미 한도 밖에 있으면 한도를 지금 거리까지 넓힙니다. 그래서 축소하는데 가까워지는 일이 없고, 확대하면 한도 안으로 조금씩 돌아옵니다. 확대하면 `moved`이고, 배율 1은 시점을 바꾸지 않습니다.
- **크기가 바뀔 때.** `Camera::resized`입니다. 움직이지 않은 시점은 지금 보는 방향에서 다시 맞추고, 움직인 시점은 그대로 둡니다. 위의 한도가 새 비를 따릅니다.
- **범위가 바뀔 때.** `Camera::reframed(aspect, before, after)`입니다. 계좌를 넣고 빼어 범위가 바뀌면 지금 보는 방향에서 새 범위에 맞추고 `moved`를 지웁니다. 범위가 같으면 시점을 그대로 둡니다. 그래서 같은 범위의 모델이 다시 와도 사용자가 보던 시점이 남습니다.
- **시점 초기화.** `Engine::reset_camera`가 붙인 `Scene`의 `reset_camera`를 부르고, 렌더러는 `Camera::start`로 돌아갑니다. JS에서는 `engine.resetCamera()`입니다. 붙이지 않았거나 3D를 쓸 수 없으면 아무 일도 없습니다. 상태가 아니라 명령이므로 `SceneInput`에 없고 듣는 쪽에 알리지 않습니다.
- **포인터.** `gesture::Gesture`가 눌린 포인터를 둘까지 누른 차례로 가집니다. 하나가 움직이면 눌린 버튼에 따라 돌리기(`Change::Turn`)나 확대(`Change::Zoom`)이고, 둘이면 두 포인터 사이가 줄어든 비로 확대입니다. 무엇을 할지는 포인터마다 누를 때 받은 `gesture::Drag`가 정합니다. 떼는 것을 놓친 포인터를 다시 누르면 새 누름의 것을 씁니다(#201의 코드 리뷰). 손가락을 벌리면 가까워집니다. 거리에 이전 손가락 사이 거리 / 새 거리를 곱하는 것은 `OrbitControls`(`_dollyOut(end / start)`, `zoomSpeed` 1)와 같고, 두 손가락의 가운데가 움직여도 돌거나 옮기지 않는 것도 같습니다(#201에서 확인). 셋째 포인터는 넣지 않고, 둘 가운데 하나를 떼면 남은 포인터가 지금 자리에서 이어서 돌립니다. 마우스의 왼쪽 버튼, 펜, 손가락은 돌리고, 가운데 버튼은 끌어서 확대합니다. 아래로 끌면 멀어지고 세기는 휠의 같은 픽셀과 같습니다. TypeScript 엔진의 `OrbitControls`와 같습니다(#201). #201 전에는 왼쪽 버튼만 받았습니다. 가운데 버튼은 누름이 아닙니다. 오른쪽 버튼은 아무것도 하지 않고, canvas 위에서 context menu를 열지 않습니다(`contextmenu`에 `preventDefault`). `OrbitControls`와 같습니다(#201). Ctrl, Meta, Shift를 누른 채 왼쪽 버튼으로 끌면 아무것도 하지 않습니다. `OrbitControls`에서는 옮기기가 될 조작인데 옮기기가 꺼져 있기 때문입니다. 누름은 그대로 됩니다. 누르면 `setPointerCapture`로 canvas 밖으로 나가도 끌기가 이어지고, `preventDefault`로 페이지가 글 선택을 시작하지 않습니다. 마우스, 펜, 손가락을 모두 Pointer Events로 받습니다. 떼는 것을 놓친 포인터가 남지 않도록 세 가지를 합니다. 캡처를 잃으면(`lostpointercapture`) 놓습니다. 버튼이 하나도 눌리지 않은 마우스가 움직이면 놓습니다. 여러 버튼을 함께 누른 뒤 처음 버튼을 떼도(`pointerup`이 오지 않음) 다른 버튼이 눌려 있는 동안 끌기가 이어집니다. `OrbitControls`가 마지막 버튼의 `pointerup`에서만 끌기를 끝내기 때문입니다(#201). #201 전에는 왼쪽 버튼이 떼어지면 놓았습니다. 이미 아는 포인터가 다시 눌리면 그 자리부터 시작합니다.
- **휠.** `gesture::wheel_zoom`이 `deltaY`를 배율로 바꿉니다. 아래로 굴리면 멀어지고, 100픽셀에 거리가 `1 / 0.95`배, 위로 굴리면 `0.95`배입니다. 줄 단위는 16픽셀, 쪽 단위는 100픽셀로 셉니다. trackpad로 확대하면 브라우저가 `ctrlKey`가 붙은 휠로 알리므로, 그런 휠은 10배로 셉니다. 다만 Control 키를 실제로 누르고 있으면 그대로 셉니다. 키는 canvas의 문서에서 capture 단계의 수동 리스너(`passive`)로 `keydown`과 `keyup`을 듣고, 그 이벤트의 `ctrlKey`로 압니다. 키 리스너는 듣는 쪽에 알리지 않고, 그림이 다른 일로 빌려져 있으면 건너뜁니다(#201의 코드 리뷰). 떼면 이 리스너도 지웁니다. canvas 위의 포인터 이동도 `ctrlKey`로 다시 맞춥니다. 다른 창으로 가서 Control의 `keyup`을 놓치면 trackpad 확대가 1배로 남기 때문입니다(#201의 코드 리뷰). `OrbitControls`는 이 경우 다음 Control `keyup`까지 1배로 셉니다. 모두 TypeScript 엔진의 `OrbitControls`(`zoomSpeed` 1)와 같습니다(#201). #201 전에는 1픽셀에 `e^0.002`배(100픽셀에 약 1.22배)였고 쪽 단위는 canvas content box의 높이였습니다. 두 칸은 한 칸을 두 번 한 것과 같습니다. 옆으로만 굴린 휠(`deltaY`가 0)은 확대하지 않고 `preventDefault`도 하지 않아, 트랙패드로 페이지를 가로로 스크롤할 수 있습니다. 포인터로 끄는 동안(`Gesture::holding`이고 휠의 `buttons`가 0이 아님)의 휠도 확대하지 않고 `preventDefault`도 하지 않습니다. `OrbitControls`가 돌리거나 끌어 확대하는 동안 휠을 무시하기 때문입니다(#201). 버튼이 눌리지 않은 휠은 떼는 것을 놓친 손가락이나 펜이 남아 있어도 확대합니다. 손가락은 떼는 것을 놓쳐도 버튼으로 알아낼 수 없어서, 남은 손가락이 휠을 계속 막지 않게 하기 위해서입니다(#201의 코드 리뷰).
- **페이지의 스크롤과 다투지 않기.** canvas 위의 터치는 돌리기와 확대에 쓰고(`touch-action: none`), canvas 위의 휠은 확대에 쓰며 페이지를 스크롤하지 않습니다(`passive: false`로 받아 `preventDefault`). 페이지는 canvas 밖에서 스크롤합니다. TypeScript 엔진과 같은 결정입니다. Ctrl을 누를 때만 휠로 확대하는 방법도 있으나, 이 화면은 돌려 보는 것이 주된 쓰임이라 택하지 않았습니다. 떼면 리스너를 지우고 `touch-action`을 붙이기 전의 인라인 값으로 되돌립니다. `window`가 없으면(Node) 리스너를 달지 않습니다.
- **테스트.** `tests/camera.rs`가 돌리기(높이의 1/4에 1/4바퀴, 아래로 1/8에 1/8바퀴, 방향, 위아래의 멈춤, 화면의 위, 높이가 없는 canvas), 확대(배율, 두 한도, 숫자가 아닌 배율), 크기와 범위가 바뀔 때의 규칙을 확인합니다. 위아래의 멈춤을 빼면 테스트 둘이 실패하는 것을 보았습니다. 같은 파일이 한도 밖에서의 확대와 축소, 배율 1과 움직임 없는 끌기, 오래 돌린 뒤의 1픽셀 끌기를 확인합니다. `tests/gesture.rs`가 포인터 하나와 둘, 셋째 포인터, 하나를 뗀 뒤, 다시 누른 포인터, 버튼이 눌리지 않은 움직임, 휠의 방향과 단위, 옆으로만 굴린 휠, 100픽셀에 `1 / 0.95`배, trackpad 확대의 10배, 가운데 버튼 끌기의 세기를 확인합니다. 기대값은 `OrbitControls`의 식에서 손으로 구했습니다(#201). `crates/engine/tests/scene.rs`가 `reset_camera`가 `Scene`에 닿는지를, `test/attach.test.mjs`가 `resetCamera`와 붙인 canvas의 리스너, `passive: false`, `touch-action`, 떼면 되돌림을 확인합니다. 리스너를 지우지 않으면 떼기 테스트가 실패하는 것을 보았습니다. 같은 파일이 가짜 WebGL 문맥에 넘어간 시점 행렬과 가짜 포인터 이벤트로, padding이 있는 canvas에서 padding을 넣은 높이만큼 끌면 처음 시점으로 돌아옴, 누르면 `preventDefault`, 여러 버튼을 누른 뒤 다른 버튼만 눌린 마우스의 움직임은 이어서 돌림, 버튼이 없는 움직임 뒤에는 돌리지 않음을 확인합니다. #201에서 더한 테스트가 가운데 버튼으로 100픽셀 끌기와 100픽셀 휠의 같은 시점, Ctrl, Meta, Shift를 누른 왼쪽 끌기는 돌리지 않음과 Shift를 누른 누름은 고름, 끄는 동안의 휠은 확대하지 않고 `preventDefault`도 하지 않음, `contextmenu`의 `preventDefault`, `ctrlKey` 휠 10픽셀과 휠 100픽셀의 같은 시점, Control 키를 누르는 동안은 그대로 셈, 문서의 키 리스너를 capture와 passive로 달고 떼면 지움을 확인합니다.
- **확인 페이지.** 시점 초기화 버튼이 있습니다. Chrome 158(화면 없음)에서 CDP의 입력 이벤트로 보았습니다. 마우스로 끌면 돌고, 휠과 두 손가락 벌리기로 가까워지고, 한 손가락으로 끌면 돌았습니다. 초기화하면 처음 그림과 같은 스크린샷이 되었습니다. 페이지를 길게 만들어 두고 canvas 위에서 휠과 터치를 써도 페이지가 스크롤되지 않았고, canvas 밖의 휠은 페이지를 200픽셀 스크롤했습니다. 페이지를 넓게 만들어 두고 canvas 위에서 옆으로 굴린 휠은 페이지를 가로로 150픽셀 스크롤했습니다. canvas에서 눌러 위의 글로 끌어도 선택된 글이 없었습니다. 실제 터치 화면과 펜에서는 보지 않았습니다. #201에서는 ego lite(Chromium)에서 두 확인 페이지의 canvas를 800 × 600으로 두고 CDP 입력으로 같은 조작을 했습니다. 가운데에서 오른쪽으로 100픽셀 끌기, 위로 300픽셀 휠, 가운데 버튼으로 위로 300픽셀 끌기, 두 손가락 사이를 100픽셀에서 200픽셀로 벌리기입니다. 네 가지 모두 두 엔진의 스크린샷이 같은 시점이었습니다(눈으로 비교). 한 task space에서 두 번째로 넣은 CDP 터치는 두 엔진 모두 멀어지는 쪽으로 움직였습니다. 그래서 두 손가락 확대는 엔진마다 따로 찍었습니다.

### 필요할 때만 그리기와 자동 회전

이슈 [#129](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/129)에서 멈춰 있을 때는 다시 그리지 않고, 켜면 큐브가 스스로 돌게 했습니다.

- **그리는 때.** 모델이 바뀔 때(`apply`), 시점이 바뀔 때(끌기, 확대, 초기화), 크기가 바뀔 때 그 자리에서 한 번 그립니다. 프레임 반복(`requestAnimationFrame`)은 자동 회전이 켜져 있고, 정면 보기가 아니고, canvas에 크기가 있는 동안에만 돕니다. 멈춘 큐브는 프레임을 요청하지 않습니다.
- **자동 회전을 켜고 끄는 비용.** `set_auto_rotate`는 위 "포트와 DI"의 "넣는 것은 그림 전체"대로 `Scene::apply`를 부르므로, 렌더러가 블록의 인스턴스와 색, 범위를 다시 계산하고 한 번 그립니다. 칸 수만큼의 계산과 그리기 한 번이고, 실제 데이터의 큐브는 칸이 수백 개라 사람이 체크박스를 누르는 빈도에서는 문제가 되지 않을 것으로 봅니다(재지 않음). 모델이 같을 때 다시 계산하지 않으려면 장면이 앞의 모델을 기억하고 견주어야 하는데, 견주는 일도 칸 수만큼 듭니다. 그래서 #129의 리뷰에서 이 비용을 받아들였습니다. 느려진 것을 재면 다시 봅니다.
- **자동 회전의 상태.** 엔진의 `EngineState::auto_rotate`이고 처음에는 꺼져 있습니다. `Engine::set_auto_rotate`가 바꾸고 `SceneInput::auto_rotate`로 장면에 넘깁니다. 엔진은 바뀔 때마다 그림 전체를 넘기므로, 붙이기 전에 켠 값도 붙일 때의 첫 `apply`에 들어갑니다. JS에서는 `engine.setAutoRotate(on)`과 `state.autoRotate`입니다.
- **돌리는 빠르기.** `spin::Spin`이 지난 프레임의 시각을 가지고, 프레임마다 그 사이의 실제 시간에 빠르기를 곱한 각을 줍니다. 30초에 한 바퀴(`TURN_SECONDS`)이고, 오른쪽으로 끄는 쪽으로 돕니다. 그래서 화면의 재생 빈도가 달라도 같은 시간에 같은 각을 돕니다. 시간은 `requestAnimationFrame`이 넘기는 시각이고, 시계 trait 없이 숫자로 받습니다(위 "포트와 DI"의 "프레임 시간"). 켠 뒤 첫 프레임은 돌지 않고, 탭이 숨었다 돌아온 것 같은 긴 간격은 한 프레임에 0.1초(`MAX_FRAME_SECONDS`)까지만 셉니다. 앞선 시각의 프레임은 돌지 않습니다. 한 프레임의 상한 0.1초는 TypeScript 엔진(`spin.ts`)과 같습니다.
- **카메라.** `Camera::spun(angle)`이 방위각만 돌립니다. 스스로 도는 것은 사용자가 움직인 것이 아니므로 `moved`를 바꾸지 않습니다. 그래서 돌던 큐브도 움직이지 않았으면 크기가 바뀔 때 지금 방향에서 다시 맞습니다.
- **쉬는 때.** 정면 보기(모델에 `focus()`가 있음)에서는 돌지 않습니다. 마주 본 단면이 돌아가지 않게 하기 위해서이고 TypeScript 엔진과 같습니다. 정면을 나오면 다시 돕니다. 포인터가 canvas를 누르고 있는 동안(`Gesture::holding`)에도 쉽니다. 손가락 밑에서 큐브가 미끄러지지 않고, 끌기가 회전에 더해지지 않게 하기 위해서입니다. 쉬는 동안에도 `Spin`의 시간은 흘려보내므로 떼었을 때 튀지 않습니다. 모델 사이를 움직이는 동안에도 쉽니다(아래 "모델 사이의 움직임").
- **숨긴 canvas.** `requestAnimationFrame`은 숨은 탭에서만 멈추고 숨긴 요소(`display: none`)에서는 멈추지 않습니다. 그래서 `ResizeObserver`가 크기 0을 알리면 프레임에서 그리지 않고 다음 프레임을 요청하지 않으며, 다시 크기를 알리면 프레임을 요청합니다. `ResizeObserver`가 없으면 숨겼는지 알 수 없어 그대로 돕니다.
- **프레임 반복.** 장면은 `requestAnimationFrame`이 부를 함수(ticker) 하나를 가집니다. 켜면 프레임을 하나 요청하고, 프레임마다 돌려서 그린 뒤 다음 프레임을 요청합니다. 끄면 요청한 프레임을 `cancelAnimationFrame`으로 취소하고 지난 시각을 지웁니다. 떼면 장면의 `Drop`이 같은 길로 취소한 뒤 ticker를 버립니다. `window`가 없으면(Node) 프레임을 요청하지 않습니다.
- **테스트.** `tests/spin.rs`가 30, 60, 120, 144 프레임에서 2초가 같은 각임, 30초에 한 바퀴, 첫 프레임, 긴 간격, 멈춘 뒤, 앞선 시각을 확인합니다. `tests/camera.rs`가 `spun`의 방향과 `moved`를, `crates/engine/tests/`가 상태와 장면에 넘기기를, `test/engine.test.mjs`가 JS의 상태, 알림, 잘못된 인자를 확인합니다. `test/attach.test.mjs`는 시각을 테스트가 넘기는 가짜 `requestAnimationFrame`으로 확인합니다. 확인하는 것은 멈춘 큐브가 프레임을 요청하지 않음, 프레임마다 돌아 그림, 붙이기 전에 켠 값, 끄거나 떼면 취소함, 정면에서 돌지 않고 나오면 다시 돎, 포인터가 누르는 동안 멈춤, 크기 0인 canvas에서 프레임을 멈추고 크기를 얻으면 다시 요청함입니다. 취소를 빼면 끄기와 떼기의 두 테스트가 실패하는 것을 보았습니다. `tests/gesture.rs`가 `holding`을 확인합니다.
- **확인 페이지.** 자동 회전 체크박스가 있습니다. Chrome 158(화면 없음)에서 `requestAnimationFrame`을 세어 보았습니다. 멈춘 동안 1초에 요청이 0번이고 그림이 그대로였습니다. 켜면 1초에 약 64번 요청하며 큐브가 돌았습니다. 끈 뒤 1초에는 요청이 0번이고 그림이 멈췄습니다. 자동 회전 중에 마우스를 누르고 있으면 그림이 그대로였고 떼면 다시 돌았습니다. `?canvas=hidden`에서 숨긴 동안 켜면 요청이 0번이었고, 보인 뒤 0.5초에 31번 요청하며 돌았습니다. 정면 보기는 확인 페이지에 고르는 UI가 없어 JS 테스트로만 확인합니다.

### 테마와 배경

이슈 [#130](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/130)에서 밖의 페이지에 넣었을 때 그 페이지의 배경에 맞출 수 있게 했습니다. 규칙은 DISPLAY.md "칸의 모양과 색"의 색의 값 항목입니다.

```js
engine.attach(canvas);                                          // 어두운 테마, 투명 배경
engine.attach(canvas, { theme: 'light', background: 'filled' });
```

- **값.** `appearance::Appearance`가 `Theme`(`Dark`, `Light`)과 `Background`(`Transparent`, `Filled`)를 가집니다. 기본은 어두운 테마와 투명 배경이고, TypeScript 엔진과 같습니다. JS의 이름(`'dark'`, `'light'`, `'transparent'`, `'filled'`)은 `Theme::parse`, `Background::parse`가 읽습니다. 모습은 엔진의 상태가 아니라 붙일 때의 선택이므로 `EngineState`에 없고, 바꾸려면 다시 붙입니다. 다시 붙이면 새 장면이므로 시점도 처음(`Camera::start`)으로 돌아갑니다. 모습을 바꾸는 일은 페이지의 테마가 바뀔 때처럼 드물고, 붙인 장면의 모습만 바꾸는 길을 두면 `Scene`에 명령이 하나 늘기 때문에 #130의 리뷰에서 이것을 받아들였습니다.
- **배경.** 투명이면 canvas를 투명하게 지워 뒤의 페이지가 비칩니다. 채움이면 TypeScript 엔진의 `background.ts`와 같이 위에서 아래로 가는 그라데이션에 둥근 빛무리를 겹쳐 그립니다(#198). 한 점의 색은 순수 함수 `palette::backdrop_at`이 정합니다. 세로 그라데이션 위에 빛무리를 그 알파만큼 겹칩니다. 빛무리는 canvas의 가로와 세로를 1로 볼 때 (0.5, 0.52)를 가운데로 0.55까지 닿고, 가운데의 알파에서 테두리의 0까지 고르게 엷어집니다. TypeScript 엔진이 정사각형 canvas에 그려 화면에 늘이므로 빛무리는 화면 비에 따라 타원이 됩니다. `palette::backdrop_image`가 이 함수로 TypeScript 엔진과 같은 512 × 512 이미지를 한 번 만들고, `gl::Backdrop`이 지운 뒤 다른 무엇보다 먼저 canvas 전체에 늘여 그립니다. 이미지의 픽셀은 4 × 4 순서 디더로 올리거나 내려 반올림합니다. 픽셀마다 반올림만 하면 한 바이트씩 끊긴 띠가 빛무리를 따라 보였고, Chromium은 TypeScript 엔진의 canvas 그라데이션을 디더링해 띠가 보이지 않기 때문입니다. `tests/palette.rs`가 4 × 4 픽셀의 평균이 본래 색에서 4분의 1 바이트 안임을 확인합니다. 그 프로그램이나 텍스처를 만들 수 없거나 이미지를 올리다 오류가 나면(`getError`) 한 가지 색(`palette::backdrop`)으로 지운 것만 남습니다. 이미지가 없는 텍스처는 검게 읽혀 canvas 전체를 검게 덮기 때문입니다. 지울 색은 `palette::clear`가 정합니다. 임의의 색은 받지 않습니다. 다른 색이 필요하면 투명으로 두고 canvas 뒤에 색을 깔면 됩니다.
- **글자와 선의 색.** 테마마다 `palette::ink`이고 #131에서 틀과 막대를 그리며 더했습니다. 어두운 테마는 `#E8EDF3`, 밝은 테마는 `#1A2233`입니다. TypeScript 엔진의 `THEME_COLORS.label`과 같습니다(#195). 처음 값 `#E6EDF3`, `#1F2328`은 #131에서 따로 골랐습니다. 축의 제목(#132)과 정면의 글자(#136)도 이 색을 쓸 것이므로, 같은 테마의 채운 배경에서 글자의 기준인 WCAG 대비 4.5 이상을 `tests/palette.rs`가 지킵니다. 한 가지 색과, 그리는 그라데이션의 네 모서리, 위아래 가운데, 빛무리의 가운데를 봅니다(#198). #130에서는 쓰는 곳 없이 값만 두지 않으려고 넣지 않았습니다.
- **고른 색.** 채운 배경의 색은 TypeScript 엔진의 `THEME_COLORS`의 `background`와 같습니다. 어두운 테마는 위 `#16213A`에서 아래 `#05070B`로 가고, 빛무리는 `rgba(70, 100, 190, 0.28)`입니다. 밝은 테마는 위 `#FFFFFF`에서 아래 `#E6EBF3`로 가고, 빛무리는 흰색 0.9입니다. 그릴 수 없을 때의 한 가지 색은 `#11151C`, `#F3F6FA`입니다. #198 전에는 한 가지 색 `#161B22`, `#F6F8FA`만 칠했습니다. `tests/palette.rs`가 TypeScript 엔진이 채운 canvas의 열두 점에서 Chromium(ego lite)으로 읽은 색과 1단계 안에서 같은지, 한 가지 색이 같은지, 어두운 쪽이 더 어두운지를 확인합니다. `test/attach.test.mjs`는 채운 배경이 그 이미지를 블록보다 먼저 그리는지, 투명 배경은 그리지 않는지, 만들 수 없으면 한 가지 색으로 지우는지를 확인합니다. 투명 배경일 때는 페이지의 배경이 테마와 밝기가 같아야 뒤에 그릴 글자와 선이 읽힙니다.
- **TypeScript 타입.** `Theme`, `Background`는 `matrix-render`의 열거형에서 `ts` feature로 만들고, `Appearance`(키가 모두 선택)는 `matrix-wasm`이 선언합니다. 그래서 이름의 원본은 `appearance.rs` 한 곳입니다.
- **잘못된 입력.** `appearance`가 객체가 아니거나 배열이면 `invalid_argument`(`key`가 `appearance`)입니다. `null`과 `undefined`는 기본값입니다. 고를 수 없는 테마나 배경은 `key`가 `theme`, `background`이고, 둘 다 틀리면 문제가 둘입니다. 두 키의 `null`도 `undefined`처럼 기본값입니다. TypeScript 엔진이 `appearance?.theme ?? 'dark'`로 받는 것과 맞췄습니다. 검사는 앞에 붙인 장면을 떼기 전에 하므로, 잘못된 입력은 아무것도 바꾸지 않습니다.
- **테스트.** `tests/appearance.rs`가 기본값과 이름 읽기, 고를 수 없는 이름을, `tests/palette.rs`가 두 배경의 밝기, 그라데이션이 TypeScript 엔진이 그린 열두 점과 같음, 한 가지 색, 디더가 4 × 4 픽셀에서 색을 지킴, 글자색의 대비를 확인합니다. `test/attach.test.mjs`는 가짜 문맥이 받은 `clearColor`, 그리기, 이미지로 확인합니다. 확인하는 것은 모습 없이 붙이면 투명, 투명 배경은 두 테마에서 투명이고 그라데이션을 그리지 않음, 채운 배경은 테마의 불투명한 색이고 어두운 쪽이 더 어두움, 채운 배경은 TypeScript 엔진과 같은 이미지를 블록보다 먼저 그림, 그 프로그램을 만들 수 없거나 이미지를 올리지 못하면 한 가지 색으로 남음, 잘못된 입력의 문제(배열과 함수 포함), 두 키의 `null`이 기본값, 잘못된 입력이면 앞의 canvas가 그대로임입니다. `test/types.test.mjs`가 선언을 확인합니다.
- **확인 페이지.** #205부터 테마와 배경은 `?theme=`와 `?background=`로 고르고 처음 한 번 붙입니다(위 "확인 페이지"). 아래는 #205 전에 선택 상자로 고르면 그 모습으로 다시 붙이던 때 본 것입니다. 페이지의 배경색과 글자색이 고른 테마를 따르므로 투명 배경에서는 테마에 맞는 페이지 색이 비칩니다. Chrome 158(화면 없음)에서 네 조합을 찍어 보았습니다. 투명이면 페이지 색이, 채움이면 테마의 배경색이 블록 뒤에 보였습니다. 블록의 색은 두 테마에서 같고, 밝은 배경에서도 블록의 면이 구분되어 보였습니다(눈으로 본 판단). 다시 붙이다 던지면 상태 줄에 이유를 보입니다. canvas의 `getContext`가 던지게 바꾼 뒤 배경을 바꾸어 `붙이지 못함: Error: ...`이 나오는 것을 보았습니다.

### 틀과 축 막대

이슈 [#131](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/131)에서 큐브를 감싸는 옅은 틀과, 한 꼭짓점에서 뻗는 세 축의 막대를 그렸습니다. 규칙은 DISPLAY.md "칸의 모양과 색"에서 틀과 축을 말하는 부분입니다. 축의 제목은 아래 "축의 제목"입니다.

- **틀.** 모델의 `frame()`(칸 단위로 나눈 상자)의 열두 모서리(`axes::edges`)를 반지름 0.011, 여섯 면의 관(`axes::frame`)으로 그립니다. 색은 테마의 `ink`이고 알파는 어두운 테마 0.08, 밝은 테마 0.1입니다(`palette::axes`). 빛을 받지 않고 카메라 쪽 면만 그립니다. TypeScript 엔진의 `CylinderGeometry(0.011, 0.011, 길이, 6)`과 `MeshBasicMaterial`입니다. 관의 두 끝 뚜껑은 그리지 않습니다. 반지름이 화면에서 1픽셀 안팎이라 보이지 않기 때문입니다. #131에서는 1픽셀 선에 알파 0.3이었고 #197에서 바꿨습니다. 모델에 틀이 없으면(정면, 블록이 없는 큐브) 틀도 막대도 그리지 않습니다. 시점을 맞추는 범위(`camera::bounds`)에는 #127부터 틀이 들어 있습니다.
- **꼭짓점.** `axes::choose_corner(toward, right, previous)`가 고릅니다. 꼭짓점을 축마다 높은 쪽인지(`Corner { high }`)로 두고, 부호를 시선 방향(`Camera::toward`)과 내적한 점수에서 화면 오른쪽(`Camera::right`)과의 내적에 0.05를 곱해 뺍니다. 그래서 카메라 쪽 꼭짓점이 가장 높고, 비기면 화면 왼쪽이 이깁니다. 앞의 꼭짓점은 다른 꼭짓점의 점수가 0.2 넘게 높을 때만 바뀌므로, 경계에서 조금 돌려도 오락가락하지 않고 바뀔 때는 한 번에 바뀝니다. 두 값은 TypeScript 엔진과 같습니다. 바로 위나 아래에서 보는 경우는 따로 다루지 않습니다. #200부터 카메라가 꼭대기 1e-6라디안 앞까지 가므로(위 "돌리기, 확대, 시점 초기화") 그 근처에서도 고릅니다. 거기서는 위의 네 꼭짓점의 점수 차가 0.2보다 작아, 돌려도 앞의 꼭짓점이 남습니다. TypeScript 엔진도 바로 위나 아래 근처(`POLE`)에서는 앞의 꼭짓점의 옆을 그대로 둡니다. 다만 TypeScript 엔진의 `chooseCorner`가 보이는 면에 닿는 막대가 둘 넘는 꼭짓점만 고르는 규칙(`visibleBars`)과 극 근처의 규칙은 이 엔진에 없습니다. 그래서 꼭대기 근처에서 고르는 꼭짓점이 두 엔진에서 다를 수 있습니다. 이 차이는 #200 전부터 있었고 #200에서 맞추지 않았습니다(#200의 코드 리뷰).
- **막대가 블록 뒤에 숨지 않음.** TypeScript 엔진은 막대 셋 가운데 둘 이상이 카메라 쪽 면에 닿는 꼭짓점만 고르거나 남깁니다. Rust 엔진은 이 거르기를 두지 않지만 같은 결과가 됩니다. 둘 미만인 꼭짓점은 카메라 쪽으로 기운(0.02 넘게) 면이 하나도 없는 꼭짓점이라 점수가 많아야 약 0.15이고, 가장 좋은 꼭짓점의 점수는 늘 0.91 이상이므로(시선이 단위 벡터라 부호와의 내적이 1 이상), 0.2 안에 들어 남을 수도 골라질 수도 없습니다. #131의 리뷰에서 거르기를 넣어 보았으나 바뀌는 결과가 없어 뺐고, `tests/axes.rs`가 어느 방향에서든 고른 꼭짓점의 막대 둘 이상이 보임을 지킵니다.
- **시점 초기화와 꼭짓점.** 초기화나 새 모델에서도 앞의 꼭짓점에서 다시 고릅니다. 시작 방향에서는 가장 좋은 꼭짓점이 다른 꼭짓점보다 0.2 넘게 앞서므로, 앞의 꼭짓점이 무엇이든 새로 붙인 것과 같은 꼭짓점이 됩니다. `tests/axes.rs`가 이것을 지킵니다.
- **막대.** 그 꼭짓점에서 계좌, 상품, 항목의 차례로 세 모서리를 따릅니다(`axes::bars`). 막대는 반지름 0.03, 열네 면, 둥근 끝마다 여섯 고리의 캡슐(`axes::rod`)입니다. TypeScript 엔진의 `CapsuleGeometry(0.03, 길이, 6, 14)`입니다. 알파는 꼭짓점에서 near, 먼 끝에서 far로 길이를 따라 옅어지고, 어두운 테마가 0.7과 0.35, 밝은 테마가 0.55와 0.28입니다. 블록과 같은 빛과 톤 매핑을 받고, 재질은 거칠기 0.4, 금속성 0.05(`light::Finish::Bar`)입니다. #131에서는 시선을 가로지르는 폭 0.1의 납작한 띠였고 #197에서 바꿨습니다.
- **구와 빛무리.** 세 막대가 만나는 꼭짓점에 반지름 0.065, 24 × 16의 구(`axes::joint`)를 near의 알파로 그립니다. 재질은 거칠기 0.3, 금속성 0.05(`light::Finish::Joint`)입니다. 그 위에 화면을 보는 지름 0.42의 원판(`axes::glow`)을 빛무리로 그립니다. TypeScript 엔진은 `ink`를 선형 값으로 가진 `Color`의 값을 canvas 그라데이션에 sRGB로 써서, 가운데가 알파 0.5이고 가장자리에서 투명한 검정이 되는 64픽셀 텍스처를 sprite에 붙입니다. 그래서 화면에 더해지는 색은 가운데에서의 거리 비율 t에 대해 선형 ink × 0.5 × (1 − t)²입니다. 이 엔진은 원판을 여덟 고리, 서른두 면으로 나누고, 꼭짓점의 색을 선형 ink × (1 − t), 알파를 0.5 × (1 − t)로 둡니다. 셰이더가 둘을 곱하므로 고리 사이에서도 (1 − t)²를 따릅니다. 어두운 테마는 더하고, 밝은 테마는 알파로 섞습니다. 톤 매핑은 하지 않습니다. 확인 페이지에서 어두운 테마의 가운데가 검은 배경 위에서 99, 104, 110이고 반지름의 절반에서 약 24임을 TypeScript 엔진에서 재어 식을 맞췄습니다.
- **그리기.** 틀의 관과 빛무리는 `gl::Strokes`가, 막대와 구는 `gl::Instanced`의 두 번째 program(`Instanced::pieces`)이 그립니다. 앞의 것은 색을 가진 꼭짓점을 빛 없이 그리고, 보일 면(`Sides`)과 섞는 법(`Blend`)을 받습니다. 뒤의 것은 블록의 셰이더를 그대로 쓰고 꼭짓점마다 법선과 색을 받으며, 방의 텍스처를 블록과 함께 씁니다. 차례는 불투명한 블록, 가리킨 칸의 윤곽선, 칸의 글자, 틀, 막대, 구, 빛무리, 옅은 블록, 고른 칸의 윤곽선입니다. TypeScript 엔진이 옅은 블록을 `renderOrder` 1로 틀과 축 다음에 그리는 것과 같아, 옅은 블록이 막대를 덮습니다. #197의 리뷰 전에는 옅은 블록 다음에 그려 앞의 옅은 블록 위에 막대가 보였습니다. 모두 깊이 검사는 하고 깊이는 쓰지 않으며 알파로 섞습니다(canvas의 알파는 미리 곱한 값). 뷰포트를 포함해 그리는 데 쓰는 상태를 스스로 정하므로 블록을 먼저 그린 상태에 기대지 않습니다. 그래서 블록 뒤의 모서리는 가려지고 선은 블록을 가리지 않습니다. 그릴 때마다(모델, 시점, 크기, 자동 회전) 꼭짓점을 앞의 꼭짓점에서 다시 고르므로 시점이 바뀌면 세 막대가 함께 옮깁니다.
- **깊이 범위.** 틀의 꼭짓점은 시점을 맞추는 상자의 꼭짓점이고 구는 꼭짓점에서 0.065(`axes::REACH`)까지 나옵니다. 그래서 `Camera::matrix`가 가까운 면과 먼 면을 상자에서 칸 하나(`DEPTH_ROOM`)씩 더 띄웁니다. 띄우지 않으면 시선이 꼭짓점을 지날 때 그 꼭짓점의 막대가 가까운 면 밖으로 나가 잘렸습니다(`tests/camera.rs`).
- **테스트.** `tests/axes.rs`가 모서리 열둘과 꼭짓점마다 셋, 막대의 차례, 여덟 방향의 꼭짓점, 비긴 두 꼭짓점의 왼쪽(앞과 뒤에서), 경계에서 떨지 않음, 뚜렷이 넘으면 바뀜을 확인합니다. 왼쪽 가중치나 떨지 않게 하는 값을 0으로 하면 테스트가 실패하는 것을 보았습니다. 같은 파일이 관이 모서리에서 0.011이고 바깥을 보며 색과 알파가 테마의 것임, 막대가 선에서 0.03이고 끝이 둥글며 near에서 far로 옅어지고 바깥을 봄, 구가 꼭짓점에서 0.065이고 near의 알파임, 빛무리가 화면을 보는 지름 0.42의 원판이고 가운데의 색과 (1 − t)²로 옅어짐을 확인합니다. `tests/palette.rs`가 테마마다의 알파를, `tests/light.rs`가 막대와 구의 재질이 TypeScript 엔진에서 잰 화소와 1 안에서 같음을 확인합니다. `tests/camera.rs`가 `toward`, `right`, `up`을, `test/attach.test.mjs`가 틀이 있으면 관, 막대, 구, 빛무리의 삼각형을 면과 고리의 수만큼 그리고, 정면에서는 새로 그리되 틀과 막대만 빠짐을 확인합니다.
- **확인 페이지.** Chrome 158(화면 없음)에서 1/8바퀴씩 끌어 여덟 방향을 찍었습니다. 여덟 장 모두 밝은 막대가 카메라 쪽 위 꼭짓점에서 뻗었고, 틀의 뒤쪽 모서리는 블록에 가려졌으며, 거의 정면에서는 왼쪽 꼭짓점이 골라졌습니다. 밝은 테마에서는 선이 어둡게 보였습니다. #197에서는 두 확인 페이지의 전체 보기를 두 테마에서 나란히 띄워, 옅은 관의 틀, 꼭짓점에서 옅어지는 막대, 꼭짓점의 구와 빛무리(어두운 테마에서 밝게, 밝은 테마에서 어둡게)가 같은 모양임을 보았습니다. 시작 시점의 높이와 거리가 달라 화면의 크기는 다릅니다. 그 차이는 #194의 하위 이슈 "시점"에서 맞춥니다.

### 축의 제목

이슈 [#132](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/132)에서 막대마다 먼 끝 너머에 축의 제목(`Axis::title()`)을 그렸습니다. 렌더러가 글자를 그리는 첫 일입니다. 규칙은 DISPLAY.md "칸의 모양과 색"의 배지입니다.

- **글자를 쓰는 곳.** `text::write`가 페이지의 `document`로 2D canvas를 하나 만들어 글자를 흰색으로 쓰고, `gl::Texts`가 그 canvas를 텍스처로 올립니다. 글꼴은 브라우저의 것(`600`, Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, system-ui)이라 wasm에 글꼴을 담지 않습니다. 셰이더가 텍스처의 알파에 테마의 `ink`를 곱하므로 텍스처는 테마를 모릅니다. 바탕과 테두리는 없습니다. `text`는 제목을 모르고 글자만 압니다. 정면의 글자(#136)가 다시 씁니다.
- **크기.** canvas의 높이는 CSS 64픽셀에 픽셀 비율을 곱한 값입니다. 픽셀 비율은 1에서 그리는 버퍼의 상한(2) 사이로 둡니다. 2를 넘으면 버퍼가 커지지 않아 더 또렷해지지 않기 때문입니다. canvas가 바뀐 크기를 알릴 때 픽셀 비율이 바뀌었으면 다시 쓰고, 다시 잰 제목으로 시점을 맞추는 범위도 다시 구합니다. 글자의 hinting 때문에 큰 글자로 잰 너비의 비가 조금 다를 수 있어서입니다(#132의 리뷰). 글자는 높이의 37/64, 좌우의 여백은 6/64입니다(TypeScript 엔진의 `pill.ts`와 같은 비).
- **글자 재기.** `fit::label(text, height, measure)`가 canvas의 크기와 글자의 크기를 정합니다. `measure`는 글자 크기에서 글자의 너비를 주는 함수이고, 브라우저에서는 2D canvas의 `measureText`, 테스트에서는 바꿔 끼운 함수입니다. 위 "포트와 DI"의 "글자 크기 재기"입니다.
- **화면의 크기.** 제목은 늘 카메라를 보는 화면의 사각형이고, 높이는 틀의 가운데에서 본 칸 0.72개(`TITLE_HEIGHT`)입니다. 카메라가 보는 점(`target`)이 아니라 틀의 가운데에서 잽니다. `target`은 제목의 자리만큼 넓힌 범위의 가운데라서 제목의 크기에 따라 움직이기 때문입니다(#132의 리뷰). 세 제목은 멀고 가까움에 상관없이 같은 크기로 보이고, 확대하면 함께 커집니다. 깊이 검사 없이 블록과 막대 위에 맨 나중에 그립니다. TypeScript 엔진의 `depthTest: false`, `renderOrder` 10과 같음을 #197에서 확인했습니다.
- **자리.** `fit::titles`가 시점, 틀, 꼭짓점, 블록의 가운데에서 세 제목의 화면 자리를 구합니다. 점은 `Camera::seen`으로 화면 높이의 절반을 단위로 하는 좌표(가로와 세로의 단위가 같음)로 옮깁니다. 제목은 막대의 먼 끝에서 칸 0.12개 떨어져, 화면에서 막대가 뻗는 쪽으로 자랍니다. 막대가 화면에서 칸 0.25개보다 짧거나(거의 점), 틀의 가운데 쪽으로 뻗으면 틀의 가운데에서 멀어지는 쪽입니다. 옆으로 가면 가까운 변을, 위아래로 가면 가까운 변을, 비스듬하면 가까운 꼭짓점을 끝에 두어 제목이 막대 위에 놓이지 않습니다. 길이는 모두 틀의 가운데에서 본 칸의 길이를 곱해 셉니다.
- **밀기와 숨기기.** 블록은 화면에서 가운데로부터 칸 0.65개(그 깊이의 길이)의 원으로 봅니다. 변이 0.8이고 모서리를 0.07 둥글린 블록의 윤곽은 대각선으로 볼 때 가운데에서 0.33 × √3 + 0.07 ≈ 0.64까지 닿기 때문입니다. #132의 리뷰 전에는 0.6이어서 제목이 블록의 모서리를 조금 덮을 수 있었습니다. #197에서 두 엔진 모두 0.65로 하기로 정했고, TypeScript 엔진(`BLOCK_REACH`)도 #210에서 0.65로 바꿨습니다. 원의 반지름은 블록 가운데의 깊이가 아니라 반지름 0.65의 공의 바깥 끝에서 잽니다(`Camera::seen_ball`, #210). 화면 가장자리나 카메라 가까이에 있는 블록은 가운데의 깊이로 잰 것보다 크게 보이기 때문입니다. 공이 시선에서 벗어난 각이 θ이고 공이 차지하는 각이 α이면 반지름은 tan(θ + α) − tan θ입니다. `tests/fit.rs`가 반 거리로 다가가 한 바퀴 도는 동안 보이는 제목이 블록의 둥근 상자의 화면 윤곽에 닿지 않음을 확인합니다. 가운데의 깊이로 재면 이 테스트가 실패합니다. 제목이 블록의 원이나 앞서 놓은 제목(칸 0.1개의 틈)에 닿으면 제목이 자라는 쪽으로 칸 1.4개까지 여덟 번에 나눠 밀고, 그래도 닿으면 숨깁니다. 자라는 쪽은 보통 막대를 따르고, 막대가 거의 점이거나 가운데 쪽으로 뻗으면 가운데에서 멀어지는 쪽입니다. 블록은 단면에서 빠진 블록과 흐린 블록을 포함한 그려진 모든 블록입니다. 카메라 뒤의 점이 있는 제목도 숨깁니다. 원의 크기와 밀고 숨기는 값은 TypeScript 엔진(`pill-spot.ts`, `axes.ts`)과 같습니다. 피하는 블록은 다릅니다. TypeScript 엔진은 흐리지 않은 블록만 피하므로, 흐린 칸이 있는 큐브에서는 TypeScript 엔진의 제목이 흐린 블록 위에 놓이고 이 엔진의 제목은 밀리거나 숨을 수 있습니다.
- **시점을 맞추는 범위.** `fit::room`이 시작 시점의 방향에서 원근 없이 놓은 세 제목의 네 꼭짓점을 공간의 점으로 주고, `camera::bounds`의 상자를 `Bounds::including`으로 그 점까지 넓힙니다. TypeScript 엔진이 제목의 자리를 맞추는 점에 더하는 것과 같습니다. 제목의 자리는 제목보다 1.15배 크게 잡습니다(`fit::ROOM`, TypeScript 엔진의 `PILL_ROOM`). #200 전에는 제목의 크기 그대로여서, 같은 canvas에서 큐브가 TypeScript 엔진보다 약 2% 크게 보였습니다. 원근을 빼므로 근사입니다. 카메라 쪽 꼭짓점은 실제로 더 가까워 막대 끝이 화면에서 조금 더 바깥에 놓입니다. 시험한 모양은 아래 테스트의 상자와 실제 데이터뿐이고 그 안에서는 잘리지 않았습니다. 아주 깊거나 변이 크게 다른 틀은 시험하지 않았습니다. 제목이 없으면(정면, 블록이 없는 큐브, Node처럼 글자를 쓸 수 없는 곳) 넓히지 않습니다.
- **남긴 차이: 글자의 굵기.** #194에서 두 확인 페이지를 같은 날짜, 계좌, 창 크기(1280 × 800, 픽셀 비율 2)로 띄워 견주니, 축의 제목이 TypeScript 엔진보다 조금 굵게 보였고 자리가 1 CSS 픽셀쯤 왼쪽 위였습니다(눈으로 본 판단, 모든 보기와 두 테마). 두 엔진 모두 같은 글꼴을 같은 굵기(`600`)로 쓰므로, 글자를 텍스처로 올리고 섞는 방식에서 오는 차이로 보입니다(원인은 확인하지 않음). 읽기와 자리에 영향이 없을 만큼 작아서 맞추지 않고 남깁니다.
- **제목을 그릴 수 없을 때.** 문맥이 제목의 program, vertex array, 버퍼를 만들지 못하면 제목 없이 큐브, 틀, 막대를 그립니다. 제목은 없어도 큐브를 읽을 수 있으므로 `Unavailable::WebGl2`로 알리지 않습니다. 텍스처를 만들지 못한 제목부터는 그리지 않고, 시점을 맞추는 범위와 다른 제목의 자리에서도 뺍니다(#132의 리뷰).
- **Node.** `window`나 `document`가 없으면 글자를 쓰지 않고 제목을 그리지 않습니다. 틀과 막대는 그대로입니다.
- **모듈.** 위 "모듈"의 표대로 `text`(부름)가 글자를 쓰고 재며, `fit`(계산만)이 자리를 정합니다. WebGL2 호출은 `gl::Texts`에 있습니다. 처음에는 `gl::Titles`였고, 정면의 칸 글자(#136)를 그리며 이름과 받는 값을 넓혔습니다.
- **테스트.** `tests/fit.rs`가 막대 끝 너머의 자리(옆, 왼쪽, 위, 비스듬함), 거의 점인 막대와 가운데 쪽으로 뻗는 막대, 블록에서 밀기, 밀 자리가 없으면 숨기기, 앞의 제목과 겹치지 않음, 칸의 길이를 따르는 간격, label의 크기와 잰 글자, 가로로 긴(2), 정사각형(1), 세로로 긴(0.5) 화면의 시작 시점에서 세 제목이 화면 안에 있음, 한 바퀴(32방향) 도는 동안 전체와 세 축의 단면에서 제목이 둘 이상 보이고, 보이는 제목이 막대 끝 가까이 있으며 블록의 윤곽(가운데에서 0.62)에 닿지 않음을 확인합니다. 0.6이던 블록의 원은 이 검사에 걸렸습니다. 밀기, 앞의 제목 보기, 가운데에서 멀어지는 방향, 비스듬한 자리, 시작 시점의 범위, 블록 보기를 빼면 각각 테스트가 실패하는 것을 보았습니다. `tests/camera.rs`가 `seen`이 행렬과 같은 자리이고 칸의 길이가 깊이를 따름을, `Bounds::including`을 확인합니다. `tests/fit.rs`는 카메라가 보는 점이 틀의 가운데에서 멀리 있어도 제목의 높이가 틀의 가운데에서 본 칸의 길이를 따름도 확인합니다. `test/attach.test.mjs`가 가짜 `document`로 세 제목을 쓰고, 픽셀 비율 2에서 높이가 두 배이고, 제목마다 사각형 하나(4점)를 그림을 확인합니다. 같은 파일이 제목의 program을 만들지 못해도 붙어서 큐브, 틀, 막대를 그림, 텍스처를 만들지 못한 제목은 범위를 넓히지 않음, 픽셀 비율이 바뀐 뒤 시점을 초기화하면 새 비율로 붙인 것과 같은 시점임을 확인합니다. 셋은 고치기 전에 실패하는 것을 보았습니다.
- **확인 페이지.** Chrome(픽셀 비율 2)에서 보았습니다. 세 제목이 막대 끝 너머에 또렷이 보였고, 1/8바퀴씩 여덟 번 끌어 한 바퀴 도는 동안 제목이 블록에 겹치지 않았습니다. canvas를 1904 × 611, 560 × 560, 300 × 580(CSS 픽셀)으로 두고 시점을 초기화했을 때 세 제목이 잘리지 않았습니다. 밝은 테마에서는 글자가 어두웠습니다. 단면은 확인 페이지에 고르는 UI가 없어 위 테스트로 확인합니다.

### 모델 사이의 움직임

이슈 [#133](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/133)에서 모델이 바뀌면 칸과 시점이 새 모습으로 이어서 움직이게 했습니다. 규칙은 DISPLAY.md "단면 분리"에서 움직임을 말하는 부분입니다.

- **값.** `motion::Picture`가 그릴 모습 하나입니다. 칸의 좌표(`motion::Key`, 계좌, 상품, 항목)마다의 블록(`Shown`, 자리, 색의 이름, 불투명도), 시점(`camera::Pose`), 틀입니다. `motion::Movement`가 두 모습과 시작한 시각, 걸리는 시간을 가집니다. 시계를 가지지 않고 모든 함수가 시각(밀리초)을 받습니다(위 "포트와 DI"의 "프레임 시간").
- **중간 모습.** `Movement::at(now)`입니다. 두 모습에 다 있는 칸은 자리와 불투명도를 잇습니다. 새 칸은 제자리에서 나타나고, 없어진 칸은 제자리에서 사라집니다. 불투명도는 곧게 잇지 않고 TypeScript 엔진의 `opacityAt`처럼 흐림을 지나는 꺾인 곡선을 따릅니다(#203). 불투명도를 `fade`(또렷함 0, 흐림 1, 사라짐 2)로 바꿔 잇고 다시 불투명도로 돌립니다. 그래서 나타나는 블록은 25%, 50%, 75%에서 0.015, 0.12, 0.89이고, 또렷한 블록이 흐려지면 0.945, 0.56, 0.175입니다. #203 전에는 불투명도를 곧게 이어 절반에서 0.5였습니다. 시점은 위치가 아니라 바라보는 점, 각, 거리를 이어 큐브를 가로지르지 않고, 방위각은 짧은 쪽으로 돕니다. 틀과 막대는 TypeScript 엔진처럼 처음부터 새 모습의 것입니다(#203). #203 전에는 두 상자의 꼭짓점을 이어, 움직이는 동안 막대를 프레임마다 다시 만들었습니다. 정면의 칸 글자와 이름은 새 모습의 것만 그리고, 그 불투명도는 아래 "정면의 칸 글자"의 "움직임"입니다. 진행은 양 끝이 느린 곡선(`ease`, 가운데에서 절반)을 따르고, 끝나면 새 모습 그대로입니다. 색은 새 모습의 것입니다. 값과 곡선은 TypeScript 엔진(`motion.ts`)과 같습니다.
- **시간.** 450밀리초(`motion::DURATION`)입니다. DISPLAY.md의 "0.45초쯤"입니다. 운영체제의 움직임 줄이기가 켜져 있으면 `motion::duration`이 0을 주고 한 번에 바뀝니다. 시간이 0인 움직임은 언제 물어도 끝난 것이고, 시작보다 이른 시각에도 새 모습을 줍니다. TypeScript 엔진의 `frameAt`과 같습니다(#133의 리뷰). 설정은 모델이 바뀔 때마다(정면 회전 잠금을 바꿀 때도) `matchMedia("(prefers-reduced-motion: reduce)")`로 읽습니다. TypeScript 엔진과 같습니다(#203). #203 전에는 붙일 때 한 번만 읽어, 붙인 뒤에 바뀐 설정은 다시 붙여야 따랐습니다. `matchMedia`가 없으면(Node) 꺼진 것으로 봅니다.
- **다시 바뀌면.** 움직이는 중에 모델이 바뀌면 그 시각의 중간 모습에서 새 움직임을 시작합니다(`Movement::toward`). 그래서 튀지 않습니다. 같은 모델이 다시 오면(자동 회전을 켜고 끌 때) 움직임을 새로 시작하지 않습니다.
- **움직이지 않는 때.** 첫 모델, 움직임 줄이기, 프레임을 요청할 수 없는 곳(Node)에서는 한 번에 바뀝니다.
- **장면에서.** 렌더러의 카메라(`Camera`)는 늘 움직임이 가는 곳이고, 그리는 동안만 중간 모습의 시점으로 그립니다. 장면이 가지는 것은 마지막 모델의 블록과 틀이고, 시점은 카메라에만 있습니다. 움직이는 동안 프레임을 요청하고 끝나면 멈춥니다.
- **시각.** 움직임은 바뀐 뒤 첫 프레임의 시각에서 시작하고, 진행도 프레임의 시각(`requestAnimationFrame`이 넘기는 값)으로 잽니다. 처음에는 바뀐 때의 `performance.now()`에서 시작했는데, 프레임의 시각은 그 프레임이 시작한 때라 같은 프레임 안의 입력에서 읽은 시각보다 이를 수 있습니다. 그러면 첫 프레임이 시작 모습을 다시 그리고 움직임이 한 프레임 밀립니다(#133의 리뷰). 첫 프레임 전에 그리는 모습(바뀐 그 자리에서 그리는 것)은 시작 모습입니다. 움직이는 중에 다시 바뀌면 마지막으로 그린 프레임의 시각에서 중간 모습을 구하므로, 화면에 있던 모습에서 이어집니다. 움직이는 동안 깊이의 범위는 앞과 뒤의 범위를 합친 상자입니다.
- **함께 쉬는 일.** 움직이는 동안 자동 회전은 돌지 않고 `Spin`의 시간만 흐릅니다. 끝나면 이어서 돕니다. 사용자가 켠 값(`autoRotate`)은 바뀌지 않습니다. 끌기, 두 손가락 확대, 휠, 시점 초기화, 숨긴 canvas는 움직임을 먼저 끝내고 새 모습에서 합니다. canvas의 크기가 바뀌면 움직임은 이어지고, 가는 곳의 시점만 새 크기에서 맞춘 시점으로 바꿉니다. 페이지가 계좌를 바꿀 때 canvas의 크기도 바꾸는 경우에 움직임이 사라지지 않게 하기 위해서입니다(#133의 리뷰). TypeScript 엔진도 움직임의 끝 시점만 바꿉니다.
- **옅은 블록.** 나타나고 사라지는 블록은 반투명합니다. `instances::layers`가 불투명한 블록과 옅은 블록을 나누고, 옅은 블록은 카메라에서 먼 것부터 둡니다. `gl::Instanced`가 인스턴스마다 알파를 받아, 불투명한 블록을 그린 뒤 옅은 블록을 깊이를 쓰지 않고 섞습니다. 그리는 호출은 많아야 둘입니다. 위 "흐린 블록과 윤곽선"의 차례 가운데 흐린 블록 부분이고, 흐린 칸(#134)이 이것을 씁니다. 옅은 블록은 틀과 막대 다음에 그려 그 위를 덮습니다(#197의 리뷰, 위 "틀과 축 막대").
- **테스트.** `tests/motion.rs`가 곡선, 시간, 칸의 이동, 나타남과 사라짐, 끝난 뒤의 모습, 시점(절반, 짧은 쪽), 틀, 중간에 다시 시작, 움직임 줄이기를 확인합니다. #203에서 25%, 50%, 75%의 블록 자리와, 나타남, 사라짐, 흐려짐, 흐린 블록의 사라짐의 불투명도를 TypeScript 엔진의 식에서 손으로 셈한 값과 견주는 테스트, 틀이 처음부터 새 모습의 것임, 글자가 70% 뒤에 나타나고 앞 글자는 바로 없어짐, `refacing`에서 글자가 내내 1임을 더했습니다. `test/attach.test.mjs`는 잠금을 다시 켤 때 글자와 이름이 절반에서 모두 1로 그려짐과, 붙인 뒤에 켠 움직임 줄이기를 다음 변경에서 따르고 끄면 다시 움직임을 확인합니다. 짧은 쪽으로 돌기, 사라짐, 끝난 뒤의 모습을 빼면 각각 실패하는 것을 보았습니다. `tests/instances.rs`가 옅은 블록을 나누고 먼 것부터 두는 차례를 확인합니다. `test/attach.test.mjs`는 시각을 테스트가 넘기는 가짜 프레임으로 계좌를 바꾸면 앞의 시점에서 시작해 프레임마다 움직이고 새 큐브의 시작 시점에서 멈춤, 움직임 줄이기면 한 번에 바뀜, 움직이는 중에 바꾸면 그 모습에서 이어짐, 움직이는 동안 자동 회전이 쉬고 끝나면 돎, 움직이는 중의 끌기는 움직임을 끝낸 뒤의 끌기와 같음, 움직이는 중에 크기가 바뀌어도 움직임이 이어져 새 크기에서 맞춘 시점에서 멈춤, 바뀐 때보다 이른 시각의 첫 프레임에서 시작해 그로부터 450밀리초에 끝남을 확인합니다. `tests/motion.rs`는 시간이 0인 움직임이 시작보다 이른 시각에도 새 모습임을 확인합니다. 정면 보기에서 돌지 않는다는 테스트는 보기가 바뀌는 움직임이 끝난 뒤에 확인하도록 고쳤습니다.
- **확인 페이지.** Chrome에서 계좌를 빼면 그 계좌의 블록이 옅어지며 사라지고 시점이 새 큐브에 맞게 움직였습니다. 450밀리초 동안 프레임을 55번 요청했고, 그 뒤 0.5초 동안은 요청하지 않았습니다. 계좌 체크박스를 빠르게 네 번 바꿨을 때 장면마다 블록이 중간 모습에서 이어졌고, 마지막 모습은 고른 계좌의 큐브였으며 콘솔 오류는 없었습니다. 첫 프레임에서 시작하게 고친 뒤에는 프레임의 시각이 첫 프레임부터 467밀리초(450밀리초와 한 프레임) 이어지고 멈췄습니다. 움직임 줄이기는 확인 페이지에서 켜 보지 않았고 JS 테스트로 확인합니다.

### 단면 분리 그리기

이슈 [#134](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/134)에서 단면을 고르면 그 면이 큐브 밖으로 빠져나오고 나머지가 흐려지게 그렸습니다. 규칙은 DISPLAY.md "단면 분리"입니다. 빠진 칸의 자리와 흐림은 모델이 정하고(위 "큐브의 화면 모델"), 렌더러는 그 자리에 그리기만 합니다.

- **흐린 칸.** 모델이 흐리게 표시한 칸(`dimmed()`)의 블록은 불투명도 0.12(`instances::opacity`)로 그립니다. 뒤의 블록이 비칠 만큼 옅고, TypeScript 엔진의 `FAINT_OPACITY`와 같습니다. 블록의 셰이더에는 반짝이는 빛(반사광)이 없어 흐린 블록도 반짝이지 않습니다. 가리킨 칸의 표시는 아래 "가리킨 칸"(#138), 고른 칸의 표시는 "눌러서 고르기"(#139)입니다.
- **그리는 차례.** 위 "모델 사이의 움직임"의 옅은 블록과 같은 길입니다. 불투명한 블록을 그린 뒤, 흐린 블록을 카메라에서 먼 것부터 깊이를 쓰지 않고 섞습니다(`instances::layers`). 흐린 블록은 깊이를 쓰지 않으므로 그 뒤의 빠진 단면을 가리지 않고 그 위에 옅게 겹칩니다. 칸의 윤곽선(#138)이 생기면 그 다음에 흐린 블록을 그립니다.
- **움직임.** 흐림은 칸의 불투명도이므로, 흐려지고 되돌아오는 것과 계좌 단위 항목의 줄이 나오고 사라지는 것이 #133의 움직임 안에서 이어집니다. 따로 더한 코드는 없습니다.
- **시점.** 전체와 단면 사이에서는 `Camera::reframed`가 보던 방향을 두고 거리와 보는 점만 새 범위에 맞춥니다. 범위가 같으면 시점을 그대로 둡니다. #128에서 만든 규칙이 그대로 맞으므로 바꾸지 않았습니다. 빠진 칸이 틀 밖에 있어 단면의 범위가 넓어지므로, 단면으로 갈 때와 돌아올 때 모두 다시 맞습니다.
- **확인 페이지.** #205부터 보기 조작은 TypeScript 확인 페이지와 같습니다. 축 선택 상자의 맨 앞이 '전체'이고, 자리 선택 상자는 그 축의 `sliceable`입니다. 엔진이 받지 않은 보기는 `QueryError`를 넘기고 조작을 엔진의 보기로 되돌리며, 이유나 지금 보기의 글은 보이지 않습니다. 아래는 #205 전의 조작입니다. 축과 단면을 고르는 선택 상자와 되돌리기 버튼(`engine.back()`)이 있습니다. 단면의 목록은 맨 앞의 '전체'와 모델의 `sliceable`에서 만든 단면이고, 이름은 분류에서 읽습니다. 단면을 고르면 버튼 없이 바로 그 보기로 가고, '전체'를 고르면 전체로 돌아옵니다(#191). 단면이나 정면을 보는 중에 축을 바꾸면 같은 방식(단면이나 정면)으로 그 축의 첫 단면에 가고, 그 축에 단면이 없으면 전체로 갑니다. 닫힌 선택 상자에서 화살표 키마다 `change`를 보내는 브라우저(Windows와 Linux의 Chrome, Firefox)에서는 키를 누를 때마다 그 단면으로 갑니다. TS 확인 페이지와 같고, 넘기는 동안 각 단면을 바로 보여 주므로 그대로 둡니다. ego lite에서 단면 네 개를 30ms 간격으로 고르면 마지막 단면에서 멈추고 글도 그 단면을 보였습니다(#192의 리뷰). 전체에서 축을 바꾸면 목록만 바뀝니다. 조작은 `subscribe`로 엔진의 보기를 따르므로, 되돌리기나 계좌 변화로 보기가 바뀌어도 선택 상자가 그 보기를 보입니다. 전체에서는 되돌리기를 끕니다. 보기를 바꾸지 못하면 그 이유를 조작 옆에 보이고, 조작은 엔진의 보기로 되돌리며, 다음에 보기가 바뀌면 그 글을 지웁니다(#134의 리뷰). 자동 회전이나 보기를 남기는 계좌 변화는 그 글을 건드리지 않습니다. 지금 보기는 '전체', '단면: <이름>', '정면: <이름>'으로 보입니다.
- **테스트.** `tests/instances.rs`가 흐린 칸의 불투명도와 그 값이 TypeScript 엔진의 `FAINT_OPACITY`(0.12)와 같음을 확인합니다. 값을 0.3으로 바꾸면 실패하는 것을 보았습니다. `test/attach.test.mjs`가 가짜 문맥의 `drawElementsInstanced`로 계좌, 상품, 항목, 계좌 단위 항목의 단면에서 불투명한 블록과 흐린 블록이 따로 그려지고, 그 수가 모델의 흐린 칸의 수와 같으며, 인스턴스의 알파가 불투명한 블록은 1이고 흐린 블록은 0.12임을 확인합니다. 불투명도를 0.4로 바꾸면 네 테스트가 모두 실패하는 것을 보았습니다. 리뷰 전에는 수만 보아 1보다 작은 어떤 값에도 통과했습니다. 같은 파일이 끌어서 돌린 뒤 단면으로 갔다 돌아와도 시선 방향(행렬의 화면 가로와 세로에 수직인 방향)이 같음을, 다른 테스트에서 단면의 시점이 다시 맞춰짐을 확인합니다. `reframed`가 방향을 두지 않고 시작 시점으로 가게 바꾸면 이 테스트가 실패하는 것을 보았습니다.
- **확인 페이지에서 본 것.** Chrome에서 계좌 단면은 왼쪽으로, 상품 단면은 위로, 항목 단면은 앞으로 빠졌고, 계좌 단위 항목(납입 한도)의 단면은 계좌별 칸이 큐브 아래에 한 줄로 나왔습니다. 계좌 단면에서는 그 계좌의 계좌 단위 항목 줄도 함께 나왔습니다. 나머지 블록은 뒤가 비치게 옅었고, 빠진 블록이 틀과 막대를 가리지 않았습니다. 되돌리면 줄이 옅어지며 사라지고 큐브가 다시 진해지는 중간 모습을 거쳐 전체 큐브로 돌아왔습니다. 콘솔 오류는 없었습니다.

### 정면 보기의 시점과 회전 잠금

이슈 [#135](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/135)에서 정면 보기에서 카메라가 면을 마주 보게 하고, 회전 잠금을 더했습니다. 규칙은 DISPLAY.md "단면 분리"의 뒷부분입니다. 칸의 글자와 이름, 그 자리를 시점에 넣는 일은 #136, #137입니다.

- **정면의 시점.** `Camera::facing(aspect, &Face)`입니다. `Face`는 모델의 `focus()`에서 만든 면의 상자(칸의 가운데에서 반 칸씩 넓힘), 면에서 보는 사람 쪽 방향(`toward`), 화면의 위(`up`)입니다. 카메라는 면의 가운데를 봅니다. 거리는 TypeScript 엔진의 `frontView`와 같습니다(#200). 면의 높이의 절반을 반쪽 시야각의 탄젠트로, 너비의 절반을 거기에 가로세로 비를 곱한 것으로 나눈 것 가운데 큰 것에 1.05를 곱하고(1보다 작지 않음), 면의 앞에서 칸의 가운데까지 0.4칸을 더합니다. #200 전에는 다른 시점과 같은 `fitted`로 면의 상자의 꼭짓점을 맞췄습니다. `tests/camera.rs`가 6 × 8 면의 거리를 손으로 구한 값(가로로 긴 비와 정사각형 9.407, 세로로 긴 비 13.910)과 비교합니다.
- **바로 위에서 보기.** 상품의 면은 바로 위에서 내려다보고 뒤(`-z`)가 화면의 위입니다. 그래서 화면의 오른쪽을 `+y`와의 외적이 아니라 방위각에서 바로 구하도록 바꿨습니다(`camera::basis`). 이 바꿈은 다른 시점의 모양을 바꾸지 않습니다. 바로 위나 아래를 볼 때 방위각은 `up`에서 읽습니다. 카메라에는 기울기(roll)가 없으므로 옆에서 보는 면의 위는 수직이어야 합니다. DISPLAY.md의 세 면이 그렇고, `matrix-view`의 `tests/cube_front.rs`가 모든 정면에서 이것을 지킵니다(#135의 코드 리뷰).
- **맞추는 범위.** 정면에서는 면의 상자를 시점을 맞추는 범위(`bounds`)에 넣습니다. 모델이 바뀔 때와 canvas 크기가 바뀔 때 같은 `fitted()`가 넣습니다(#135의 리뷰 전에는 크기가 바뀔 때 빠졌습니다). 면에는 빈 칸이 있어 블록만 담은 범위보다 넓습니다. 넣지 않으면 막 맞춘 정면의 거리가 이미 축소의 한도 밖이라 휠로 멀어지지 않았습니다(JS 테스트가 잡음). #200부터 정면의 확대 한도는 이 범위가 아니라 면에서 구합니다(위 "확대").
- **흐린 칸.** 정면의 모델에는 흐린 칸이 없습니다(위 "정면"). 그래서 단면에서 정면으로 갈 때 흐린 블록은 #133의 움직임 안에서 옅어져 사라지고, 나오면 다시 옅게 나타납니다. 따로 더한 코드는 없습니다.
- **돌아갈 시점.** 정면에 들어갈 때의 카메라와 그때 맞추던 범위를 기억합니다. 정면을 나오면 그 카메라에서 `Camera::reframed`로 새 범위에 맞춥니다. 들어온 보기로 돌아가면 범위가 같아 기억한 시점 그대로이고, 전체에서 정면으로 바로 갔다가 되돌려 단면으로 가면 기억한 방향에서 단면에 맞춥니다. 전체에서 단면으로 갈 때와 같은 시점입니다(#135의 리뷰). 크기가 바뀌어 있으면 `Camera::resized`의 규칙대로 움직이지 않은 카메라만 다시 맞춥니다. 정면에서 다른 면으로 바로 가면 기억은 처음 들어갈 때의 것 그대로입니다.
- **회전 잠금.** 엔진의 `EngineState::front_locked`이고 처음에는 잠금입니다. `Engine::set_front_locked`가 바꾸고 `SceneInput::front_locked`로 장면에 넘깁니다. 자동 회전과 같은 길이라 보기를 바꿔도 그대로이고, 붙이기 전에 정한 값도 첫 그림에 들어갑니다. JS에서는 `engine.setFrontLocked(on)`과 `state.frontLocked`입니다.
- **돌릴 수 있는지.** `gesture::can_turn(facing, locked)`가 보기의 종류와 잠금만으로 정합니다. 잠긴 정면에서만 끌기가 돌리지 않습니다. 확대와 시점 초기화는 됩니다. 정면에서 시점을 초기화하면 면을 다시 마주 봅니다. 풀어서 돌린 뒤 다시 잠그면 면을 다시 마주 봅니다(움직임 안에서). 끄는 도중에 다시 잠가도 같습니다. 나머지 끌기는 무시되고 면을 다시 마주 봅니다. 잠금이 바로 지켜지는 쪽을 택했고, JS 테스트가 이것을 지킵니다(#135의 코드 리뷰). 전체와 단면에서는 잠금과 상관없이 돌립니다.
- **크기가 바뀔 때.** 정면에서 움직이지 않은 카메라는 새 비에서 면에 다시 맞추고, 확대한 카메라는 그대로 둡니다.
- **풀고 상품의 면을 돌리기.** 상품의 면은 바로 위(극각 0)에서 봅니다. 풀고 끌면 `Camera::dragged`가 극각을 1e-6라디안 앞에서 멈추게 하므로(#200) 첫 끌기에서 시점이 거의 기울지 않고, 극각이 0에 가까운 동안 옆으로 끌면 시선을 축으로 그림이 돕니다. TypeScript 엔진도 같습니다. #200 전에는 0.05라디안 앞에서 멈춰 첫 끌기에서 약 3도 기울었습니다.
- **자동 회전.** 정면에서는 쉬고 나오면 이어집니다. #129에서 만든 규칙 그대로입니다.
- **테스트.** `crates/engine/tests/`가 처음의 잠금, 바꾸기와 바뀌지 않음, 보기를 바꿔도 그대로, 장면에 넘기기, 붙이기 전의 값을 확인합니다. `test/engine.test.mjs`와 `test/types.test.mjs`가 JS의 상태, 알림, 잘못된 인자, 없앤 뒤, 선언을 확인합니다. `tests/gesture.rs`가 `can_turn`의 네 경우를, `tests/camera.rs`가 세 면에서 면의 가운데가 화면의 가운데, 면의 위가 화면의 위, 오른쪽이 화면의 오른쪽이고, 세 가로세로 비에서 면 전체가 들어오며 한쪽을 0.85 넘게 채움을 확인합니다. `test/attach.test.mjs`가 세 축의 정면에서 시선이 면에 수직, 단면에서 정면에 갔다 나오면 앞의 시점으로 돌아감, 전체에서 정면으로 갔다가 단면으로 나오면 앞의 방향에서 단면에 맞춤, 정면에서 크기가 바뀌어도 휠로 멀어짐, 잠긴 정면에서 끌어도 그대로이고 휠은 확대함, 풀면 돌고 다시 잠그면 면을 마주 봄, 정면에서 초기화하면 면을 마주 봄을 확인합니다. 기억한 시점 대신 다시 맞추게 바꾸면 돌아가는 테스트가 실패하는 것을 보았습니다.
- **확인 페이지.** 정면 보기 체크박스와 정면 회전 잠금 체크박스가 있습니다. 정면 보기는 고른 단면의 단면과 정면을 오가고, 켠 채로 다른 단면을 고르면 그 단면의 정면으로 갑니다(#191). 전체에서는 끕니다. #205 전에는 체크박스가 다른 조작처럼 바꾸지 못한 이유를 조작 옆에 보였고(#205부터는 위 "단면 분리 그리기"의 확인 페이지처럼 보이지 않음), 엔진이 받지 않은 값은 엔진의 상태로 되돌리며, 상태가 바뀔 때마다 `state.frontLocked`를 따릅니다. ego lite(Chromium)에서 세 축 모두 정면으로 가 면을 마주 보았고 흐린 칸이 없었으며, 되돌리면 단면으로 돌아왔습니다. 잠긴 정면에서 끌어도 그림이 그대로였고, 풀면 돌았으며, 다시 잠그면 면을 다시 마주 보았습니다(스크린샷을 눈으로 비교). 계좌의 면은 빛이 위, 오른쪽, 앞에서 와서 다른 면보다 어둡게 보였습니다. 빛은 이 이슈에서 바꾸지 않았습니다.

### 정면의 칸 글자

이슈 [#136](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/136)에서 정면 보기의 칸 앞면에 2D 표와 같은 값과 각주 번호를 그렸습니다. 규칙은 DISPLAY.md "단면 분리"의 정면 보기 부분입니다. 글자와 번호는 모델의 `label()`에서 읽고, 렌더러는 값을 계산하지 않습니다. 행과 열의 이름은 아래 "정면의 행과 열 이름"(#137)입니다.

- **그리는 곳.** 글자는 칸의 블록에서 보는 사람 쪽 면(`focus().toward()`) 바로 앞(칸 0.004개)의 정사각형에 붙습니다. 정사각형은 블록의 면과 같은 크기(칸 0.8개)이고, 화면의 위는 `focus().up()`입니다. 네 꼭짓점은 `fit::cell::quad`가 정합니다. 칸의 면과 함께 움직이므로 canvas 위에 HTML을 겹치지 않고, 축의 제목과 같은 2D canvas 텍스처의 길을 씁니다(위 "글자"). 블록이 없는 칸도 글자가 있으면 같은 자리에 그립니다.
- **글자를 쓰는 곳.** `text::write_cell`이 칸마다 정사각형 canvas 하나에 글자를 흰색으로 쓰고, 번호를 그 뒤에 씁니다. canvas의 한 변은 픽셀 비율과 상관없이 224픽셀입니다. TypeScript 엔진처럼 한 칸을 280픽셀로 쓰고, 블록의 면이 칸 0.8개이기 때문입니다(#202). #202 전에는 CSS 128픽셀에 픽셀 비율을 곱했습니다. 텍스처는 mipmap을 만들고, 페이지가 `EXT_texture_filter_anisotropic`을 주면 anisotropy를 8(문맥의 최대가 더 작으면 그 최대)로 둡니다. TypeScript 엔진의 칸 글자와 같고, 비스듬히 돌려 볼 때 글자가 덜 뭉개집니다. 행과 열의 이름도 같게 읽고, 축의 제목은 전처럼 선형으로만 읽습니다(`gl::Sampling`).
- **맞추는 규칙.** `fit::cell::lettering`이 TypeScript 엔진의 `fitLabel`과 같은 규칙으로 정합니다(#202). 바라는 글자 크기는 칸 0.22개(canvas 한 변의 0.275)이고, 양옆에 한 변의 0.075(블록 0.8에서 0.06)를 둥근 모서리의 여백으로 비웁니다. 먼저 한 줄로 바라는 크기에 맞춰 보고, 넘치면 두 줄로 나눌 자리마다 두 줄 가운데 넓은 줄과 줄 높이 1.15의 두 줄 높이에 맞는 크기를 셉니다. 가장 큰 두 줄의 크기가 한 줄로 줄인 크기의 1.25배 이상일 때만 두 줄로 씁니다. 나눌 자리는 공백이 있으면 공백뿐이고, 공백이 없고 숫자가 있으면 숫자와 글자가 바뀌는 곳과 `~` 뒤이며, 숫자도 없고 네 글자 이상이면 글자 사이 어디든입니다. 숫자(`1,800`처럼 숫자와 쉼표, 마침표, 퍼센트)는 가운데를 자르지 않습니다. 각주 번호는 넓이를 셀 때 마지막 줄에 함께 들어갑니다. 줄마다 가운데에 놓고, 두 줄은 칸의 가운데를 사이에 두고 위아래로 놓입니다. 글자의 너비는 크기에 비례한다고 보고 한 번만 잽니다. #202 전에는 한 줄만 썼고, 높이는 한 변의 0.28이었습니다.
- **각주 번호.** 번호는 쉼표로 이은 한 덩어리이고, 글자 크기의 0.55배로 마지막 줄 바로 뒤(1픽셀 띄움)에 글자 크기의 0.32배만큼 올려 씁니다. TypeScript 엔진의 `MARK_SCALE`, 틈, 올림과 같습니다. #202 전에는 글자 크기의 0.05배를 띄웠습니다.
- **글자색.** 블록 위의 글자는 색의 이름과 상관없이 `#0D1520` 하나입니다(`palette::lettering`). TypeScript 엔진의 `TONE_INK`와 같습니다(#195). 빛, 카메라 방향, 가리킴에 따라 바뀌지 않습니다. 빈 칸의 글자는 테마의 `ink`입니다.
- **테두리.** 블록 위의 글자는 밝은 테두리 `#E8EDF3`(`palette::halo`, TypeScript 엔진의 `LETTERING_HALO`)을 두릅니다(#208). 굵기는 글자와 번호가 저마다 제 크기의 0.2배이고 절반이 글자 밖에 놓입니다. 페이지의 canvas가 테두리를 그리지 못하면 테두리 없이 글자만 씁니다. `text::write_cell`이 canvas에 모든 글자와 번호의 테두리를 검정으로 먼저 그리고 흰 글자를 채웁니다. 셰이더는 알파를 걷어낸 흰 정도로 글자와 테두리를 나눠 글자는 `ink`, 테두리는 `halo`로 칠합니다. 흰 글자뿐인 축의 제목과 행과 열의 이름은 그대로 `ink`입니다. 테두리를 두를지는 칸이 블록인지에 따르고, `Words`에 담겨 블록이 빈 칸이 되면 글자를 다시 씁니다.
- **대비의 기준.** WCAG 2의 보통 글자 기준인 4.5 이상을 빛을 받기 전의 블록 색에서 봅니다. TypeScript 엔진의 `renderer-ink.test.ts`와 같은 기준이고, `tests/palette.rs`가 다섯 색 모두에서 4.5 이상(비과세 5.36에서 과세이연 8.14)이고 흰색보다 나음을 확인합니다. 빛을 받은 면에서는 대비가 떨어집니다. #196 전의 빛으로 밝힌 면을 80도까지 기울여 보면 2.08(비과세)까지 내려갔습니다. #136과 #190에서는 그래서 검정과 흰색 가운데 그 프레임에 밝힌 면과 대비가 큰 쪽을 고르고, 4.5 이상이면 지금 색을 두어 돌릴 때 깜박이지 않게 했습니다. #195에서 사용자가 TypeScript 엔진처럼 하나로 두기로 정해 그 계산과 테스트(모든 방향에서 4.5 이상, 지금 색을 두는 규칙)를 뺐습니다. #196에서 빛을 TypeScript 엔진과 같게 한 뒤에도 면을 똑바로 볼 때 다섯 색과 네 면의 20 가운데 12가 4.5 아래이고, 가장 낮은 것은 왼쪽 면의 비과세 2.66입니다. TypeScript 엔진도 같습니다. #208에서 `light::shade`로 여섯 면과 네 쪽으로 80도까지 기운 방향을 재니 510가지 가운데 372가지가 4.5 아래이고 가장 낮은 것은 1.12였습니다. 밝힌 면의 밝기가 0.014에서 0.61까지 퍼져, 빛이나 블록 색을 조금 바꿔서는 맞출 수 없었습니다. 후보는 면마다 글자색 고르기, 글자 뒤의 바탕, 글자의 테두리였고, 사용자가 테두리를 골랐습니다(위 "테두리"). 면마다 고르는 길은 TypeScript 엔진에 Three.js의 빛 계산을 CPU로 옮겨야 했고, 바탕은 모든 칸에 생겨 화면이 바빠지기 때문입니다. 이제 글자는 면이 아니라 테두리 위에서 읽히므로, 이슈가 말한 각도 테스트는 되살리지 않았습니다. 어느 방향에서든 글자 옆의 색이 테두리라 각도마다 같은 검사가 되기 때문입니다. 대신 `tests/palette.rs`가 글자색과 테두리의 대비가 4.5 이상(15.6)임을, `test/attach.test.mjs`가 정면의 세 축에서 블록 칸의 글자와 번호를 모두 테두리부터 그리고 빈 칸은 두르지 않음, 셰이더에 테두리 색을 줌을 확인합니다. 빈 칸의 `ink`는 위 "테마와 배경"의 테스트가 배경에서 4.5 이상임을 지킵니다.
- **가려짐.** 칸 글자는 불투명한 블록 다음, 흐린 블록 앞에 깊이 검사를 하며 그리고, 깊이는 쓰지 않으며, 뒷면은 그리지 않습니다. 그래서 정면을 나올 때 옅게 나타나는 흐린 블록이 그 뒤에서 사라지는 글자를 덮습니다(#136의 코드 리뷰 전에는 글자가 흐린 블록 위에 진하게 보였습니다). `gl::Instanced::draw`가 불투명한 블록과 흐린 블록 사이에 글자를 그리는 일을 받습니다. 잠금을 풀고 돌리면 다른 블록 뒤의 글자는 가려지고, 면의 뒤에서는 보이지 않습니다. 축의 제목은 전처럼 모든 것 위에 그립니다. `gl::Texts::draw`의 `Among`이 이 둘을 나눕니다.
- **움직임.** 칸 글자는 `motion::Picture`의 `letters`입니다. 열쇠는 칸의 좌표와 면의 방향의 짝(`motion::Spot`)입니다. 같은 칸이라도 다른 면의 글자는 다른 글자로 봅니다. 방향이 다르고 각주 번호가 다를 수 있기 때문입니다. 그래서 한 면의 정면에서 다른 축의 면으로 바로 가면, 두 면에 다 있는 칸의 앞 글자는 앞 면에 붙은 채 사라지고 새 면의 글자가 나타납니다. #136의 코드 리뷰 전에는 열쇠가 칸뿐이어서 앞 글자가 첫 프레임부터 새 면의 방향과 번호로 바뀌었습니다. 블록처럼 두 모습에 다 있으면 자리와 불투명도를 잇고, 앞 모습에만 있는 글자는 움직임이 시작할 때 바로 없어집니다. 새 모습의 글자는 TypeScript 엔진의 `textOpacity`처럼 움직임의 70%까지 보이지 않고, 남은 30% 동안 0에서 1이 됩니다(#203). 이 진행은 곡선을 따르지 않은 시간의 비입니다. 그래서 정면에 들어가면 글자가 끝 무렵에 나타나고, 나오거나 다른 면으로 가면 앞 면의 글자가 바로 없어집니다. 다른 정면으로 가도, 같은 정면에서 모델만 바뀌어도 새 글자는 같은 곡선으로 나타납니다. 정면 회전 잠금을 다시 켜 같은 단면을 다시 마주 보기만 하는 움직임처럼 블록, 글자, 이름, 틀이 같고 시점만 바뀌는 움직임은 `Movement::refacing`이고, 글자가 내내 1입니다. TypeScript 엔진에서 잠금이 글자를 그대로 두는 것과 같습니다. 글자는 블록이 있는 칸이면 그 모습의 블록 자리에 놓입니다. 전체에서 정면으로 바로 가면 단면의 블록이 큐브 밖으로 빠지는 동안 글자도 블록에 붙어 갑니다. #136의 리뷰 전에는 새로 나타나는 글자가 처음부터 도착할 자리에 떠 있었습니다. 블록이 없는 칸의 글자는 제자리에서 나타납니다. TypeScript 엔진은 글자를 처음부터 도착할 자리에 두지만, 보이기 시작하는 70%에서는 블록이 거의 도착해 있어 차이가 작으므로 블록에 붙이는 것은 그대로 두었습니다. #203 전에는 #136 이슈의 "움직임에 맞춰"를 따라 들어갈 때와 나올 때 모두 움직임 전체에 걸쳐 바꿨습니다. 사라지는 글자의 텍스처는 움직임이 끝날 때(`settle`) 풉니다.
- **다시 쓰기.** `gl::Texts`의 텍스처는 글자의 열쇠(제목은 차례, 칸 글자는 `Spot`)마다 하나입니다. 모델이 바뀌어도 글자와 번호가 그대로인 칸은 다시 쓰지 않습니다. 칸 글자의 canvas는 픽셀 비율을 따르지 않으므로 픽셀 비율이 바뀌어도 다시 쓰지 않습니다(#202). 행과 열의 이름도 같습니다. 제목은 픽셀 비율이 바뀌면 다시 씁니다.
- **그릴 수 없을 때.** 문맥이 칸 글자의 program을 만들지 못하면 글자 없이 정면을 그립니다. 쓰지 못하거나 텍스처를 만들지 못한 칸 글자는 그 글자만 빠지고, 다음 모델에서 다시 씁니다(#136의 코드 리뷰 전에는 하나가 실패하면 모두 빠졌습니다). 축의 제목은 전처럼 텍스처를 만들지 못한 제목부터 빠집니다. Node처럼 `document`가 없으면 쓰지 않습니다.
- **테스트.** `tests/fit_cell.rs`가 짧은 글자가 바라는 크기로 한 줄에 가운데 놓임, 공백이 있으면 공백에서 두 줄로 나눔, 공백이 없으면 숫자와 글자 사이에서 나눔, 숫자를 자르지 않음, 네 글자 이상의 글자는 글자 사이에서 나눔, 두 줄의 이득이 1.25배에 못 미치면 한 줄로 줄임, 번호가 마지막 줄 1픽셀 뒤에 작고 높게 놓임, 번호도 맞출 너비에 듦, 세 면에서 사각형이 면 바로 앞에 있고 보는 사람에게 왼쪽에서 오른쪽, 아래에서 위로 놓임을 확인합니다. `tests/motion.rs`가 정면에 들어갈 때 글자의 불투명도가 0, 50%와 70%에서 0, 85%에서 0.5, 끝에서 1임과, 나올 때 처음부터 없음, 움직이는 블록과 함께 나타나는 글자가 블록에 붙어 감, 다른 면으로 갈 때 앞 면의 글자는 바로 없고 새 면의 글자는 절반에서 0임, `refacing`에서 글자가 내내 1임을 확인합니다(#203). 블록을 따르지 않게 하면 이 테스트가 실패하는 것을 보았습니다. `test/attach.test.mjs`가 가짜 `document`와 문맥으로 세 축의 정면에서 글자가 있는 칸마다 그 글자를 씀, 움직임이 끝나면 칸마다 사각형 하나를 불투명도 1로 그림, 그 사각형이 칸의 면 앞에 블록과 같은 너비로 놓이고 깊이 검사와 뒷면 가리기를 켠 채 그려짐, 빈 칸은 테마의 `ink`이고 블록 위는 모두 `#0D1520`임(#195), 각주 번호가 글자보다 작게 그 칸의 canvas에 쓰임, 칸의 canvas가 224픽셀임, 칸 글자와 이름의 텍스처를 mipmap과 anisotropy 8로 읽음, 정면을 나올 때 절반에서 이미 그리지 않음, 면에서 면으로 갈 때 85%에서 새 면의 글자와 이름만 옅게 그림, 정면에 들어갈 때 사라지는 흐린 블록을 글자 뒤에 그림, 잠금을 다시 켤 때 절반에서 글자와 이름을 모두 1로 그림, 한 칸의 canvas가 2D 문맥을 주지 않아도 나머지 글자를 그림, 정면을 나와 움직임이 끝나면 제목의 텍스처만 남음을 확인합니다. 코드 리뷰 뒤에 더한 이 다섯 테스트는 모두 고치기 전에 실패하는 것을 보았습니다. 번호는 번호가 있는 항목 단면(`sample_display`)으로 따로 봅니다. 번호를 쓰지 않게 바꾸면, 또 칸 글자를 `Among::Screen`으로 그리게 바꾸면 각 테스트가 실패하는 것을 보았습니다. 축 제목의 고정 행렬과 픽셀 비율이 바뀐 뒤 칸 글자를 다시 쓰는 일은 가짜 문맥으로 테스트하지 않았습니다(#136의 리뷰).
- **확인 페이지.** ego lite(Chromium, 픽셀 비율 2)에서 실제 데이터의 일반 위탁계좌, 미국 주식, 정산·인출 세금의 정면을 보았습니다. 세 면 모두 글자와 번호가 읽혔고, #195 전에는 계좌의 면은 블록 위의 글자가 흰색, 상품의 면은 검정, 블록이 없는 `불가`와 `—`는 테마의 글자색이었습니다. 번호가 다섯인 `3.3~5.5%`도 칸 안에 들어갔습니다. 정면으로 가는 도중에는 글자가 돌아가는 칸의 면에 붙은 채 옅게 보였습니다. 코드 리뷰를 고친 뒤 일반 위탁계좌의 정면에서 미국 주식의 정면으로 바로 가 보니, 도중에 겹치는 칸의 앞 글자는 옆면에서 옅어지고 새 글자는 윗면에 나타났습니다. 콘솔은 보지 않았고 페이지에 오류 글은 없었습니다. #195 뒤에 ego lite에서 중개형 ISA(일반형)의 정면을 TypeScript 확인 페이지와 나란히 보았습니다. 블록의 색과 블록 위의 글자색이 같았습니다.

### 정면의 행과 열 이름

이슈 [#137](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/137)에서 정면 보기의 칸 바깥에 행과 열의 이름을 그렸습니다. 규칙은 DISPLAY.md "단면 분리"의 정면 보기 부분입니다. 이름과 그 자리, 자라는 방향은 모델의 `headers()`에서 읽습니다.

- **그리는 곳.** 이름은 면의 평면 위, 블록 앞면의 깊이에 놓입니다. `Header::at()`과 `away()`를 면의 오른쪽(`up × toward`)과 위(`up`)에 내려 2D로 자리를 정하고, 다시 3D로 올립니다. 행의 이름은 왼쪽에서 오른쪽 끝을 칸에 붙이고 그 행과 같은 높이에 놓입니다. 열의 이름은 위에 놓입니다. 계좌 단면에서 계좌에만 있는 항목의 행은 그 행의 아래에 이름이 놓입니다. 칸 글자와 같은 2D canvas 텍스처의 길(`text::write_name`)을 쓰고, 글자색은 테마의 `ink`입니다.
- **자리를 정하는 순수 함수.** `fit::header::place`가 2D의 네 꼭짓점을 줍니다. 이름은 칸에서 0.45칸 들어온 자리에서 시작합니다. 행의 이름은 바깥으로 자랍니다. 열의 이름은 모두 0.9칸 이하이면 그 열 가운데에 똑바로 서고, 하나라도 넓으면 모두 그 열에서 시작해 45도로 칸에서 멀어지는 쪽으로 기웁니다. 한 모습을 지키려는 규칙이고, 값은 TypeScript 엔진의 `layoutHeaders`와 같습니다. 기운 이름은 TypeScript 엔진처럼 왼쪽 가운데를 그 자리에 두고 돌립니다(#202). #202 전에는 아래 모서리가 칸의 가장자리(칸 가운데에서 0.5칸)를 넘지 않도록 위쪽 이름은 왼쪽 아래, 아래쪽 이름은 왼쪽 위 모서리에 붙였습니다. #202에서 다시 재니, 높이 0.27칸인 이름의 가장 가까운 모서리는 칸 가운데에서 0.55 − 0.135 × sin 45° ≈ 0.455칸입니다. 칸의 가장자리는 0.045칸 넘지만 블록의 면(0.4칸)과는 0.055칸 떨어져 블록에 겹치지 않습니다. 그래서 TypeScript 엔진과 같게 두었습니다. `tests/fit_header.rs`가 기운 이름이 블록의 면 밖에 있음을 확인합니다. 옆 열의 기운 이름은 기운 방향과 직각으로 0.71칸 떨어져 높이(0.27칸)보다 넓어 겹치지 않습니다. 면 위에서 옆으로도 위아래로도 자라지 않는 이름(`away`가 면의 방향뿐인 이름)은 자리를 받지 않고 그리지 않습니다. 지금의 모델에서는 생기지 않지만, #137의 코드 리뷰 전에는 칸 위에 겹쳐 그려졌을 것입니다.
- **크기.** `fit::header::label`이 TypeScript 엔진의 `headerTexture`와 같게 정합니다(#202). 한 칸을 280픽셀로 쓰고 픽셀 비율은 곱하지 않습니다. 글자 크기는 칸 0.2개이고, 글자의 너비가 3.2칸을 넘으면 3.2칸에 맞게 줄이되 칸 0.15개 아래로는 줄이지 않습니다. 그래서 아주 긴 이름은 3.2칸보다 넓을 수 있습니다. 너비는 글자의 너비에 양옆으로 칸 0.04개씩을 더하고, 높이는 글자 크기 × 줄 높이 1.15에 칸 0.04개(위아래로 절반씩)를 더합니다. `fit::header::size`는 쓴 canvas를 280으로 나눠 칸으로 바꿉니다. 줄을 나누거나 자르지 않습니다. #202 전에는 높이가 0.32칸이었고 너비는 3.2칸을 넘지 않게 모양째 줄였습니다. 실제 데이터에서 가장 긴 이름은 `중개형 ISA (서민형·농어민형)`이고, 확인 페이지에서 기운 채 읽혔습니다.
- **시점.** 정면의 `Face`의 범위에 이름의 꼭짓점을 모두 더합니다. `Camera::facing`이 그 범위의 가운데를 보고 범위 전체를 화면에 맞추므로, 이름이 한쪽(행의 이름이 있는 왼쪽, 열의 이름이 있는 위)에 몰리면 보는 점이 그쪽으로 옮겨 가고 이름이 잘리지 않습니다. 같은 면인지는 이름을 더한 범위가 아니라 모델의 `focus()`로 가립니다. #202 전에는 이름의 범위가 픽셀 비율에 따라 조금 바뀌었으므로, #137의 코드 리뷰 전에는 픽셀 비율이 바뀐 뒤 모델이 다시 오면 확대해 둔 시점이 정면으로 돌아갔습니다. 보는 사람이 움직이지 않은 시점은 같은 면이라도 다시 맞춰, 이름이 생기거나 없어져도 잘리지 않습니다.
- **가려짐.** 칸 글자처럼 깊이 검사를 하고 뒷면은 그리지 않습니다(`Among::Blocks`). 칸 밖에 있으므로 흐린 블록 다음에 그립니다.
- **움직임.** 이름은 `motion::Picture`의 `headings`입니다. 열쇠는 축의 제목, ID, 면의 방향의 짝(`motion::Tag`)입니다. 한 면에서 축과 ID가 같은 이름은 둘이 아닙니다. 계좌 단면에서 칸 위의 항목과 칸 아래의 항목은 분류에서 scope가 다른 항목(`combination`과 `plate`)이고, 한 항목의 scope는 하나뿐이기 때문입니다. 그래서 `away`를 열쇠에 넣지 않았습니다(#137의 코드 리뷰). 칸 글자처럼 다른 면의 같은 이름은 다른 이름으로 보고, 두 모습에 다 있으면 꼭짓점을 잇습니다. 불투명도는 칸 글자와 같아, 앞 모습에만 있는 이름은 바로 없어지고 새 모습의 이름은 움직임의 마지막 30%에 나타납니다(#203). 사라지는 이름의 텍스처는 움직임이 끝날 때(`settle`) 풉니다.
- **다시 쓰기와 그릴 수 없을 때.** 칸 글자와 같습니다. 이름이 그대로이면 텍스처를 다시 쓰지 않습니다(칸 글자와 달리 모든 이름을 하나씩 보며 남깁니다). 이름의 canvas는 픽셀 비율을 따르지 않으므로 픽셀 비율이 바뀌어도 다시 쓰지 않고, 자리와 정면의 범위도 그대로입니다(#202의 코드 리뷰). 그 전에는 픽셀 비율이 바뀌면 모두 다시 쓰고 자리와 범위를 새로 정했습니다(`place_names`). #137의 코드 리뷰 전에는 다음 모델이 올 때까지 새 텍스처를 옛 사각형에 늘여 그렸습니다. 문맥이 이름의 program을 만들지 못하면 이름 없이 정면을 그리고, 쓰지 못한 이름은 그 이름만 빠지며 범위도 넓히지 않습니다.
- **테스트.** `tests/fit_header.rs`가 행의 이름이 칸 가까이에서 끝나 바깥으로 자라고 그 행과 같은 높이임, 짧은 열의 이름이 열 가운데에 똑바로 섬, 하나라도 넓으면 모두 45도로 기움, 아래쪽 이름은 아래로 기움, 옆 열의 기운 이름이 겹치지 않음, 기운 이름이 블록의 면 밖에 있음, 이름이 0.2칸 크기에 0.04칸 둘레를 가짐, 긴 이름이 3.2칸에 맞게 작아짐, 아주 긴 이름은 0.15칸에서 멈추고 3.2칸보다 넓어짐을 확인합니다. `test/attach.test.mjs`는 이름의 글자 크기가 42에서 56픽셀 사이임도 확인합니다. `tests/motion.rs`가 두 모습에 다 있는 이름은 절반에서 두 자리의 가운데에 있고, 절반에서는 남는 이름도 새 이름도 0, 85%에서 0.5이며, 앞 모습에만 있는 이름은 바로 없음을 확인합니다(#203). `test/attach.test.mjs`가 세 축의 정면에서 모든 이름을 씀, 이름마다 사각형 하나를 테마의 `ink`로 깊이 검사를 켠 채 그림, 이름이 `away()`의 쪽에서 칸 밖에 있음, 640 × 480, 1200 × 400, 400 × 900의 canvas에서 모든 이름의 꼭짓점이 화면 안에 있음, 정면을 나오면 칸 글자와 함께 바로 없어지고 텍스처가 풀림을 확인합니다. 가짜 문맥의 `bufferData`가 wasm 메모리의 view를 그대로 들고 있어 다음 할당에 값이 바뀌었으므로, 실제 WebGL2처럼 그 자리에서 복사하게 고쳤습니다.
- **확인 페이지.** Chrome(픽셀 비율 2)에서 모든 계좌를 넣고 세 축의 정면을 canvas 900 × 500, 600 × 600, 400 × 800(CSS 픽셀)으로 보았습니다. 아홉 경우 모두 이름이 잘리지 않았고 서로 겹치지 않았습니다. 연금저축펀드와 중개형 ISA (서민형·농어민형) 단면에서 계좌에만 있는 항목의 이름이 그 행의 아래에 기울어 놓였습니다.

### 가리킨 칸

이슈 [#138](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/138)에서 마우스가 멈춘 블록을 찾아 밝히고, 그 칸을 JS에 알렸습니다. 규칙은 DISPLAY.md "칸 고르기"이고, 알리는 때는 TypeScript 엔진의 `hoverNotice`와 같습니다. 위 "화면 좌표에서 칸 찾기"와 "흐린 블록과 윤곽선"의 결정대로 만들었습니다.

- **칸 찾기.** `Camera::ray`가 화면의 점(카메라의 `seen`과 같은 좌표)을 지나는 광선을 주고, `pick::first`가 광선이 처음 만나는 블록 상자를 슬랩 방법으로 찾습니다. 그 블록이 흐리면(불투명도가 1보다 작으면) 아무것도 고르지 않으므로, 흐린 블록과 그 뒤에 비치는 블록은 가리킬 수 없습니다. 카메라 뒤의 상자는 만나지 않습니다. 광선이 시작하는 점을 담은 상자도 만나지 않습니다. 끝까지 확대하면 카메라가 블록 안에 들어갈 수 있는데(#200), 안에서는 면의 뒤만 보이고 TypeScript 엔진의 raycast는 앞면만 만나 그 블록을 지나치기 때문입니다(#200의 코드 리뷰). 후보는 움직임이 끝난 모습(`settled`)의 블록이고, 블록이 움직이는 동안에는 가리킨 칸이 없습니다.
- **포인터.** 손가락이 아니고(마우스나 펜) 누른 버튼이 없는 `pointermove`와 `pointerup`이 가리킵니다. 그래서 끌기를 마치고 떼면 그 자리의 블록을 다시 가리킵니다. 터치, 버튼을 누른 이동, `pointerdown`, `pointerleave`는 가리킨 칸을 지웁니다. TypeScript 엔진의 `hover.ts`와 같습니다. #199 전에는 마우스만 가리켰고, 뗀 뒤에는 마우스가 움직여야 다시 가리켰습니다. canvas는 누른 포인터를 붙잡으므로 canvas 밖에서 뗀 `pointerup`도 받습니다. content box 밖의 점에서는 칸을 찾지 않으므로, 끌다가 canvas 밖에서 떼면 아무것도 가리키지 않습니다(#199의 코드 리뷰). 광선은 content box 기준의 좌표로 만들고(`padding`을 뺌), 알리는 좌표는 canvas의 왼쪽 위에서의 CSS 픽셀입니다. `padding`은 붙일 때와 크기가 바뀔 때만 읽고 마우스가 움직일 때는 읽지 않습니다. 크기를 알기 전의 content box는 `clientWidth`, `clientHeight`에서 `padding`을 뺀 것입니다(#138의 코드 리뷰). 크기만 바뀌면 포인터의 canvas 안 좌표는 그대로이므로, 다시 그릴 때 같은 좌표로 칸을 다시 찾습니다.
- **알리는 때.** 블록 위의 이동은 좌표가 바뀌었으므로 늘 알립니다. 이동 없이 다시 그릴 때(자동 회전, 크기 바뀜, 새 모델)는 가리킨 칸이 바뀐 때만 알립니다. 블록을 떠나면 `undefined`를 한 번 알립니다. 떼기와 다른 canvas에 붙이기도 가리킨 칸이 있었으면 `undefined`를 알립니다.
- **알리는 길.** 렌더러는 그릴 때 `SceneEvent::Hover(Option<HoverPoint>)`를 모아 두고, 빌림이 끝난 뒤 `attach`가 받은 `Tell`로 넘깁니다. 이벤트 처리, 프레임, 크기 감시, `apply`, `reset_camera`가 모두 그렇게 합니다. `apply`는 wasm의 엔진을 빌린 채 불리므로, wasm의 `Pointing`(#138에서는 `Hovers`)은 엔진이 빌려져 있으면 받은 것을 쌓아 두고 변경, 붙이기, 떼기, 시점 초기화가 끝난 뒤 알립니다. 알림 안에서 엔진을 다시 불러도 panic하지 않고, 알림 안에서 생긴 것은 지금의 것 다음에 알립니다. `Pointing`은 엔진을 약하게(`Weak`) 가집니다. 엔진이 장면을, 장면이 `Tell`로 `Pointing`을 가지므로, 강하게 가지면 고리가 생겨 `free()`한 엔진의 장면이 canvas를 놓지 않습니다(#138의 코드 리뷰).
- **이름과 값.** `HoverPoint`는 칸과 좌표뿐이고, `matrix-engine`의 `Engine::hover`가 분류에서 계좌, 상품, 항목의 이름을 붙이고 2D 표와 같은 값 하나(`cell_value`의 `text()`)를 붙여 `CubeHover`를 만듭니다. 계좌에만 있는 항목의 칸에는 `product`가 없습니다. 분류에 없는 ID는 ID를 이름으로 씁니다. 듣는 쪽이 없으면 이름을 붙이지 않습니다.
- **강조.** 가리킨 블록은 색을 선형 공간에서 흰색 쪽으로 절반 옮겨 밝힙니다(`palette::hovered`). 그리고 블록의 1.12배 상자의 모서리를 테마의 `ink` 색 선으로 그립니다. 둘 다 TypeScript 엔진의 `highlight.ts`와 같습니다(#199). 가리킨 칸이 바뀔 때만 다시 그립니다.
- **둥근 모서리.** 칸 찾기는 둥근 모서리의 mesh가 아니라 블록 크기(0.8칸)의 상자와 만나는지 봅니다. TypeScript 엔진은 mesh에 광선을 쏘므로 모서리의 둥근 부분(반지름 0.07칸) 바깥의 아주 좁은 곳에서만 두 엔진이 다릅니다. 이 차이는 맞추지 않았습니다. 그곳은 블록 가장자리의 몇 픽셀이고, mesh에 쏘려면 상자 하나가 아니라 그 삼각형마다 광선을 계산해야 하기 때문입니다(#199).
- **테스트.** `tests/camera.rs`가 광선 위의 점이 그 화면의 점에 보임을, `tests/pick.rs`가 가까운 블록, 블록 사이의 빈 곳, 앞의 흐린 블록, 뒤의 흐린 블록, 카메라 뒤, 축과 나란한 광선을, `engine`의 `tests/hover.rs`가 이름, 2D 표와 같은 값, 좌표를 확인합니다. `test/attach.test.mjs`가 정면의 블록 위에 멈춘 마우스의 알림, 떠날 때 한 번, 이동마다 새 좌표, `pointerleave`, 터치, 이동 없이 다시 그릴 때 알리지 않음, 떼기와 다시 붙이기, 멈춘 듣는 쪽, 알림 안의 변경, 펜, 뗀 뒤 다시 가리킴, 밝힌 블록과 1.12배 상자의 열두 모서리 선이 `ink` 색이고 깊이 검사를 함을 가짜 WebGL2 문맥으로 확인합니다. `tests/palette.rs`가 밝힌 색이 선형 공간에서 흰색 쪽 절반임을 확인합니다.
- **확인 페이지.** Chrome에서 블록 위에 마우스를 두면 계좌, 상품, 항목의 이름과 값이 마우스 옆에 나오고, 블록이 밝아지며 윤곽선이 보였습니다. canvas 밖으로 나가면 사라졌습니다. `?canvas=padded`에서도 밝힌 블록이 마우스 아래에 있었습니다.

### 눌러서 고르기

이슈 [#139](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/139)에서 블록을 눌러 칸을 고르고, 고른 칸에 윤곽선을 그렸습니다. 규칙은 DISPLAY.md "칸 고르기"입니다.

- **누름 가려내기.** `gesture::Taps`가 계산만 하는 상태입니다. 처음 누른 포인터가 같은 포인터로, 누른 자리에서 5 CSS 픽셀(손가락은 10) 안에서 떼면 누름입니다. 값은 TypeScript 엔진의 `CLICK_SLOP`, `TOUCH_SLOP`과 같습니다. 그 사이 한 번이라도 거리를 넘으면 끌기이고, 돌아와서 떼도 누름이 아닙니다. 둘째 포인터가 눌리면 확대이므로 누름이 아닙니다. 누른 채 휠로 확대한 것도 누름이 아닙니다(#139의 코드 리뷰). #201부터 끄는 동안의 휠은 확대하지 않으므로, 이것은 키를 누른 채 누른 것처럼 끌지 않는 누름에만 일어납니다. 블록이 움직이는 동안 누른 것, 누른 동안 그림이 바뀐 것(#139의 코드 리뷰), 왼쪽이 아닌 버튼, `pointercancel`과 `lostpointercapture`도 누름이 아닙니다. content box 밖의 padding을 누른 것은 고르지도 지우지도 않습니다(#139의 코드 리뷰). 떼는 자리는 가리킨 칸과 같이 content box 기준으로 재어 광선을 만듭니다.
- **고르기.** 누른 자리에서 `pick::first`가 무엇을 처음 만나는지 봅니다. `pick::Hit::Block`이면 그 칸을, 아무것도 없으면 `None`을 `SceneEvent::Pick`으로 알립니다. `pick::Hit::Faint`(흐린 블록)이면 알리지 않아 선택이 그대로입니다. `matrix-wasm`의 `Pointing`이 엔진이 빌려지지 않았을 때 `select`를 부르고, 바뀌면 `subscribe`의 듣는 쪽에 알립니다. 렌더러는 선택을 따로 가지지 않습니다. 그래서 상태 알림은 `States`로 나누어 엔진과 `Pointing`이 함께 씁니다.
- **고른 칸의 윤곽선.** 모델의 `selected()` 칸을 `apply`에서 찾아 둡니다. 블록 크기(0.8칸)의 1.02, 1.04, 1.06배 상자 셋의 모서리를 테마의 빨강(`palette::selected`, TypeScript 엔진의 `THEME_COLORS.selected`와 같은 값) 선으로 그립니다. 선 셋이 붙어 있어 가리킨 칸의 선 하나보다 굵게 보입니다. TypeScript 엔진의 `selection.ts`와 같습니다(#199). 블록이 없는 칸도 그 자리에 같은 상자를 그립니다. 블록이 움직이는 동안 윤곽선도 그 블록을 따라갑니다. 블록이 없는 칸의 윤곽선은 움직임이 시작될 때 이미 끝 자리에 있습니다. 움직임은 블록만 잇기 때문이고, TypeScript 엔진도 같습니다. 정면처럼 틀이 없는 보기에서도 그립니다. #199 전에는 블록이 있으면 1.16배 뒤집은 껍질로, 없으면 너비 0.05칸의 띠로 그렸습니다.
- **테스트.** `tests/gesture.rs`가 마우스의 누름, 거리를 넘었다 돌아온 끌기, 손가락의 더 넓은 거리, 둘째 손가락, 처음이 아닌 누름, 취소를, `tests/pick.rs`가 앞의 흐린 블록을 `Hit::Faint`로 만남을 확인합니다. `test/attach.test.mjs`가 블록을 누르면 고르고 상태의 듣는 쪽에 알림, 손가락의 누름, 빈 곳을 누르면 지움, 끌기는 고르지 않음, 흐린 블록을 누르면 그대로임, 고른 블록에 세 상자의 선이 가리킨 칸의 선과 다른 색으로 그려짐, 블록이 없는 고른 칸에도 같은 세 상자가 그 자리에 그려짐을 확인합니다. 흐린 블록에서 선택을 지우게 바꾸면 그 테스트가 실패하는 것을 보았습니다.
- **확인 페이지.** 고른 칸의 이름과, API로 블록 없는 칸을 고르는 버튼, 선택을 지우는 버튼을 더했습니다. Chrome에서 블록을 누르면 그 칸이 골라지고 빨간 윤곽선이 남았습니다. 끌어서 돌린 뒤에도 선택은 그대로였고, 빈 곳을 누르면 지워졌습니다. API로 고른 블록 없는 칸은 계좌의 정면 보기에서 빨간 띠로 보였습니다. 전체 보기에서는 다른 블록 뒤에 가려졌습니다.

## 도구

| 항목 | 결정 |
|---|---|
| toolchain | `engines/rust/rust-toolchain.toml`이 안정 버전 하나를 정확히 고정. `rustfmt`, `clippy`, `wasm32-unknown-unknown`을 함께 적음. 올리는 것은 따로 PR |
| edition | 2024. workspace에 한 번 적음 |
| 형식 | `rustfmt` 기본값. `cargo fmt --check`가 `pnpm test`에 듦 |
| lint | workspace의 `[workspace.lints]`에 모으고 crate마다 `[lints] workspace = true`로 따름. `clippy::all`과 위 "panic"의 lint. `pnpm test`는 경고를 실패로 셈(`-D warnings`) |
| 테스트의 lint | `engines/rust/clippy.toml`이 `#[test]` 안의 `unwrap`, `expect`, 색인을 허용. 테스트 도구 함수는 `#[test]` 밖이라 허용되지 않으므로 `Result`를 돌려주고 테스트가 `unwrap`함 |
| 부동소수 | `matrix-query`와 `matrix-view`의 `lib.rs`에 `#![deny(clippy::float_arithmetic)]`. `[lints] workspace = true`와 crate만의 lint를 `Cargo.toml`에 함께 적을 수 없어 소스에 둠 |
| 테스트 | 아래 표 |

### 명령

| 하는 일 | 명령 |
|---|---|
| 전체 검사 | 루트에서 `pnpm test`. 데이터 검사, pnpm 패키지, Rust 검사의 차례 |
| Rust 엔진만 검사 | 루트에서 `pnpm run test:rust`. `engines/rust`에서 `cargo fmt --all --check`, `cargo clippy --workspace --all-targets --locked -- -D warnings`, 조회만 있는 빌드의 `cargo clippy -p matrix-wasm --all-targets --locked --no-default-features -- -D warnings`, `cargo test --workspace --locked`를 차례로 실행한 뒤, 루트에서 `pnpm run build:rust`와 `node --test "engines/rust/test/**/*.test.mjs"`를 실행. 사용자가 쓰는 빌드 명령을 검사가 함께 돌게 함(#57) |
| wasm 패키지 빌드 | `engines/rust`에서 `node scripts/build-package.mjs`. 루트에서는 `pnpm run build:rust`(#57). 결과는 `target/package`. 루트의 `pnpm install`이 npm의 `wasm-pack` 패키지를 두고, 그 패키지가 처음 불릴 때 wasm-pack을 GitHub에서 받음. wasm-pack은 다시 wasm-bindgen CLI와 wasm-opt를 받음. 그래서 처음 빌드할 때는 네트워크가 필요함. CI는 이 셋을 캐시함(아래). 설치 스크립트는 `pnpm-workspace.yaml`의 `allowBuilds`로 돌리지 않음 |
| 선언 파일 다시 만들기 | `engines/rust`에서 `UPDATE_TYPES=1 cargo test -p matrix-wasm --lib` |

- 명령은 `engines/rust` 안에서 실행합니다. rustup은 지금 디렉터리에서 `rust-toolchain.toml`을 찾으므로, 루트에서 `--manifest-path`로 부르면 고정한 버전을 쓰지 않습니다.
- `rust-toolchain.toml`의 버전이 없으면 `engines/rust`에서 `rustup toolchain install`이 그 버전을 설치합니다. CI도 같은 명령을 쓰고, `Swatinem/rust-cache`로 `engines/rust`의 빌드 결과를 캐시합니다.
- CI는 `actions/cache`로 wasm-pack 실행 파일(npm 패키지 안의 `binary/`)과 wasm-pack이 받는 wasm-bindgen CLI, wasm-opt(`~/.cache/.wasm-pack`)를 캐시합니다. 실행마다 GitHub에서 받다가 받기가 실패하면 코드와 상관없이 `pnpm test`가 실패했기 때문입니다(#168). 키는 운영체제와 `pnpm-lock.yaml`, `engines/rust/Cargo.lock`입니다. 앞의 것이 wasm-pack의, 뒤의 것이 wasm-bindgen의 버전을 정합니다. 키가 바뀌면 처음부터 다시 받습니다. 앞의 캐시에서 시작하면 옛 버전의 폴더도 함께 되살아나 새 키로 다시 저장되므로, 버전을 올릴 때마다 캐시가 커지기 때문입니다.
- 로컬에서는 실행 파일이 `node_modules` 안에, wasm-bindgen과 wasm-opt가 wasm-pack이 정하는 운영체제의 캐시 디렉터리(Linux는 `~/.cache/.wasm-pack`, macOS는 `~/Library/Caches/.wasm-pack`)에 남으므로 처음 한 번만 받습니다. 다른 자리를 쓰려면 `WASM_PACK_CACHE`를 정합니다.
- `--locked`는 `Cargo.lock`과 `Cargo.toml`이 어긋나면 실패합니다. `Cargo.lock`은 커밋합니다.

wasm은 wasm-pack으로 묶고 wasm-pack이 wasm-opt를 돌립니다. 빌드 대상, 배포 빌드의 설정, 묶음의 모양은 [RUST_PACKAGE.md](RUST_PACKAGE.md)에 있고, 묶는 명령은 아래 "명령"의 표에 있습니다.

### 소수

비율은 직접 만든 소수로 계산합니다. `u128` 정수와 소수점 아래 자릿수의 짝이고 `matrix-query`의 `src/decimal.rs`에 둡니다. 퍼센트 글자와 반올림은 `matrix-view`의 `src/text.rs`에 둡니다. 이슈 [#104](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/104)에서 만들었습니다.

- 계산에 필요한 것은 음이 아닌 수의 읽기, 더하기, 곱하기, 100 곱하기, 반올림 한 가지뿐입니다. 나누기와 음수가 없습니다.
- `Decimal::parse`는 스키마가 적는 비율의 글자(`0`이나 0으로 시작하지 않는 숫자, 0으로 끝나지 않는 소수 부분)만 읽고 나머지는 `None`입니다. 더하기와 곱하기는 `checked_add`, `checked_mul`이고 결과를 자르거나 반올림하지 않습니다. `u128`에 담기지 않으면 `None`입니다. 두 값은 담은 자릿수와 상관없이 값이 같으면 같습니다(`0.5 × 0.2 == 0.1`). 끝의 0을 지운 모양끼리 견주므로 자릿수가 아무리 떨어져도 넘치지 않습니다.
- 퍼센트 글자는 `percent_text`, 범위는 `percent_range_text`입니다. 100을 곱한 값을 소수점 아래 넷째 자리에서 한 번만 반올림하므로 셋째 자리까지 남습니다. 비율의 여섯째 자리에서 반올림하고 소수점은 글자로 옮기므로, 어떤 `Decimal`을 받아도 넘치지 않습니다. 범위는 반올림한 글자로 두 끝을 견줍니다. TypeScript 엔진의 `percentText`, `percentRangeText`와 같습니다.
- 한도는 두 가지입니다. 비율 하나는 소수점 아래 15자리 이하이고, 한 칸에 답할 수 있는 비율을 모두 더하면 1000 이하입니다. 넘으면 데이터를 합칠 때 `DataProblem::UnsupportedRate`, `DataProblem::UnsupportedRateSum`으로 알립니다. JS의 `code`는 둘 다 `unsupported_rate`입니다.
- 비율 하나의 자릿수만으로는 한도가 되지 않습니다. 한 칸에 비율이 몇 건 있는지에 따라 더한 값이 커지기 때문입니다. 그래서 칸마다 합을 봅니다. 칸 조회가 고르는 건은 그 칸에 답할 수 있는 규칙의 일부이고, CELL_VALUE.md의 `A`와 `B`는 서로 다른 건을 더한 것이라 `A + B`는 그 합을 넘지 않습니다.
- 그러면 값 `A × (1 + B)`는 A와 B가 반씩일 때 가장 커서 250500.25 이하이고, 소수점 아래는 30자리 이하입니다. 그 정수는 약 2.5×10³⁵라 `u128`의 최댓값(약 3.4×10³⁸)보다 작습니다. `matrix-view`의 `tests/limit.rs`가 이 값을 `None` 없이 계산하는지 확인합니다.
- 실제 데이터의 비율은 이 한도에서 멉니다. 자릿수와 칸의 합은 `data/`에서 구할 수 있습니다.
- `Decimal`은 공개 타입이라 한도 밖의 값도 만들 수 있습니다. 그래서 더하기와 곱하기는 `Option`을 돌려줍니다. 처음에는 `+`, `*`로 두었으나, 밖에서 만든 큰 값이 테스트 빌드에서는 멈추고 wasm 빌드에서는 알리지 않고 틀린 값을 내서 바꿨습니다. 데이터 검사를 통과한 비율을 CELL_VALUE.md의 순서대로 계산하면 `None`이 나오지 않습니다.
- `rust_decimal`은 쓰지 않습니다. 곱한 결과의 소수 자릿수가 28을 넘으면 알리지 않고 반올림합니다. `checked_mul`도 `0.00000000000000000001 × 0.00000000000000000003`에 `Some(0)`을 돌려주었습니다. CELL_VALUE.md는 계산 중에 자르거나 반올림하지 않는다고 정합니다. `to_f64` 같은 부동소수로 가는 길도 있습니다.
- 부동소수로 가는 길은 lint가 막습니다.

### 테스트

| 확인하는 것 | 방법 | crate |
|---|---|---|
| 계약 사례 `cell`, `diff`. 데이터와 질의의 오류 | 네이티브 `cargo test`. `tests/contract/`를 글자로 읽음 | `query` |
| 계약 사례 `display`, `display_table`. 소수, 단면의 값, 화면 모델 | 네이티브 `cargo test` | `view` |
| 상태가 바뀌는 순서, 다시 계산하는 범위, 바뀔 때 알림 하나, `Scene`이 받는 입력 | 네이티브 `cargo test`. 기록하는 `Scene` | `engine` |
| 색의 값, mesh, 그릴 블록의 목록, 시점, 꼭짓점, 움직임, 칸 찾기, 글자 맞춤의 계산 | 네이티브 `cargo test`. 순수 함수 | `render` |
| 질의의 모양 검사 | 네이티브 `cargo test` | `wasm` |
| 엔진이 아는 상태 이름, 법적 상태, 비율의 기준이 스키마와 같음 | 네이티브 `cargo test`. `schemas/rules.schema.json`을 읽음 | `query` |
| 빌드한 패키지가 JS에서 계약 사례를 모두 통과함. 두 오류, JS에서만 생기는 잘못, 듣는 쪽의 예외와 다시 들어오는 호출, 두 번의 `dispose` | `node --test`. 패키지의 공개 진입점만 씀 | `wasm` |
| 그려진 모습 | 확인 페이지에서 눈으로 | `render` |

- 경계 안쪽은 모두 네이티브로 테스트합니다. 브라우저 crate를 쓰는 `render`도 계산은 순수 함수로 떼어 네이티브로 테스트합니다.
- 경계는 실제로 쓰는 쪽처럼 JS에서 테스트합니다. `wasm-bindgen-test`는 쓰지 않습니다. 네이티브 테스트와 JS 테스트 사이에서 더 확인하는 것이 없습니다.
- 구조 규칙의 검사는 아래 "검사"에 있습니다.

### 의존 crate를 고르는 기준

- 실패하는 테스트가 요구할 때만 더합니다.
- `matrix-query`, `matrix-view`, `matrix-engine`은 `serde`, `serde_json`과 feature `ts`의 `ts-rs`만 씁니다. 여기에 더하려면 이 문서를 고칩니다.
- `default-features = false`로 더하고 쓰는 feature만 켭니다. C 빌드 단계가 있는 crate는 쓰지 않습니다.
- wasm에 들어가는 의존을 더하는 PR은 배포 빌드의 `.wasm` 크기를 더하기 전과 후로 이슈의 comment에 적습니다.
- 개발 의존은 자유롭게 쓰되 wasm에 들어가지 않게 합니다.

## 검사

구조 규칙은 `pnpm test`가 확인합니다. 검사는 테스트만 있는 crate `matrix-architecture`의 `crates/architecture/tests/structure/`에 있고 `cargo test`로 돕니다. 이슈 [#96](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/96)에서 만들었습니다.

| 규칙 | 테스트 |
|---|---|
| workspace의 모든 crate가 위 "crate"의 표에 있음 | `a_crate_missing_from_the_table_is_a_violation`, `the_workspace_follows_the_crate_table` |
| crate 사이의 의존은 표가 허락한 것뿐임. 개발 의존도 셈 | `a_dependency_the_table_does_not_allow_is_a_violation` |
| 브라우저를 모르는 crate는 `wasm-bindgen`, `web-sys`, `js-sys`에 닿지 않음. 건너서 들어오는 의존과, 일반 의존이 wasm 대상에서만 끌어오는 의존도 셈. 개발 의존과 빌드 의존은 wasm에 들어가지 않으므로 따라가지 않음 | `a_crate_that_must_not_know_the_browser_reaching_a_browser_crate_is_a_violation`, `a_browser_crate_reached_only_through_a_dev_dependency_is_not_a_violation`, `a_browser_crate_reached_only_through_a_build_dependency_is_not_a_violation` |
| 경로로 가리킨 로컬 패키지는 `engines/rust` 안에 있음. TypeScript 엔진을 가리키는 의존이 여기에 걸림 | `a_local_package_outside_the_rust_workspace_is_a_violation` |
| crate의 `src/`와 `build.rs`의 문자열에 `data/` 경로가 없음 | `a_string_with_a_data_path_is_a_violation`, `a_data_path_inside_a_macro_is_a_violation`, `engine_sources_have_no_data_paths` |
| `matrix-render`의 계산만 하는 모듈(`src/` 아래에서 맨 위 모듈이 `lib`, `gl`, `scene`, `text`가 아닌 `.rs` 파일)이 브라우저에 닿지 않음. `wasm_bindgen`, `web_sys`, `js_sys`의 경로와 `extern crate`, 계산 모듈이 아닌 것을 가리키는 `crate::` 경로(`lib.rs`가 다시 내보낸 `crate::attach` 따위), 브라우저 모듈을 가리키는 `super::` 경로가 위반. `use`, 코드, 매크로 안의 경로를 모두 봄 | `a_browser_crate_or_browser_module_in_a_source_is_a_reach`, `a_source_of_only_computation_reaches_nothing`, `a_crate_path_to_anything_but_a_compute_module_is_a_reach`, `a_path_inside_a_macro_is_a_reach`, `an_extern_crate_of_the_browser_is_a_reach`, `every_rust_file_of_a_compute_module_is_checked_and_nothing_else`, `the_compute_modules_of_the_renderer_do_not_reach_the_browser` |

규칙마다 어긴 예를 가짜 입력으로 만들어 위반이 나오는 것을 확인하고, 실제 workspace(`cargo metadata --all-features`)와 실제 소스에 같은 검사를 돌려 위반이 없는 것을 확인합니다.

crate 표의 원본은 `crates/architecture/tests/structure/crates.rs`의 `TABLE`입니다. crate를 더하거나 의존 방향을 바꾸려면 `TABLE`과 위 "crate"의 표(쓸 수 있는 crate, 브라우저)를 함께 고칩니다. 표에 없는 crate는 workspace에 넣는 순간 검사가 실패합니다. 아직 없는 crate의 행은 그 crate가 생기면 바로 적용됩니다.

`data/` 경로 검사는 소스를 `syn`으로 구문 분석해 문자열 리터럴을 읽습니다. 매크로(`include_str!` 등) 안의 문자열도 읽습니다. 문자열 하나를 `/`로 나눈 조각 가운데 `data`가 있으면 위반입니다. `../../data`, `./data`처럼 끝에 `/`가 없는 경로와 `data` 하나만 있는 문자열도 위반입니다. `my-data/x`와 `metadata/kind`는 걸리지 않습니다. 주석과 문서 주석(`///`, `//!`, `#[doc]`)은 보지 않습니다. syn은 문서 주석을 `#[doc]` 속성의 문자열로 바꾸므로 이 속성은 건너뜁니다. 잡지 못하는 것이 있습니다.

- 문자열을 이어 붙여 만든 경로(`concat!("da", "ta/")`, `format!`). 리뷰에서 봅니다.
- 바이트 문자열(`b"data/"`).
- `src/` 안의 `#[cfg(test)]` 코드도 엔진 소스로 셉니다. 테스트가 고정된 데이터를 읽어야 하면 `tests/`에 둡니다.

TypeScript 엔진을 가리키는 규칙은 Cargo의 의존만 봅니다. 소스가 TypeScript 엔진의 파일을 글자 경로로 읽는 경우는 위 `data/` 경로 검사처럼 따로 잡지 않습니다. 두 엔진을 잇는 길로 REPOSITORY.md가 정한 것은 의존 목록이기 때문입니다.

## 확인한 사실

결정에 쓴 사실은 저장소에 넣지 않은 시험 crate로 확인했습니다. 환경은 macOS(arm64), rustc 1.100.1, wasm-bindgen 0.2.130, wasm-pack 0.15.1, Node v26.13.1입니다. 빌드는 `opt-level = "s"`, `lto = true`의 배포 빌드입니다.

| 확인한 것 | 결과 |
|---|---|
| 실제 데이터 전체를 받는 시간(200번의 평균) | JS 객체를 `serde-wasm-bindgen`으로 1.30ms, `JSON.stringify`한 글자를 `serde_json`으로 0.73ms, 미리 만든 글자 0.56ms |
| `&str` 인자에 숫자를 넘김 | `RuntimeError: memory access out of bounds` |
| 객체 하나를 `serde-wasm-bindgen`으로 읽고 타입이 틀린 값을 넘김 | 읽기 오류(`invalid type: floating point 42.0, expected a string`). `QueryError`로 바꿀 수 있음 |
| `#[wasm_bindgen]` 구조체를 `Err`로 돌려줌 | `instanceof` 그 클래스는 참, `instanceof Error`는 거짓, `stack` 없음 |
| `js_sys::Error`에 `name`과 `problems`를 넣어 돌려줌 | `instanceof Error` 참, `name`과 `problems`를 읽을 수 있음, `stack` 있음 |
| 배열의 범위 밖을 읽어 panic | `RuntimeError: unreachable`. 그 뒤 같은 객체의 `free()`가 "attempted to take ownership of Rust value while it was borrowed"로 실패. 새 객체는 동작 |
| 내보낸 클래스 | `free()`와 `[Symbol.dispose]()`가 생김 |
| `unchecked_param_type`, `unchecked_return_type` | 메서드와 getter 모두 `.d.ts`에 적은 타입 이름이 나옴 |
| `ts-rs`(feature `serde-compat`)의 `#[serde(tag = "status")]` 열거형 | `{ "status": "resolved", ... } \| { "status": "unknown", ... } \| ...`. `skip_serializing_if` 필드에 `#[ts(optional)]`이면 `component?: string`. `u64`는 `bigint` |
| `serde`, `serde_json`, `serde-wasm-bindgen`, `js-sys`로 만든 wasm | 133,843바이트(gzip 59,528바이트) |
| 위에 `rust_decimal`을 더함 | 152,990바이트(gzip 66,574바이트) |
| `rust_decimal`의 `checked_mul`로 소수 자릿수 28을 넘는 곱 | 알리지 않고 반올림함 |

## 검토한 대안

- **crate 두 개(순수한 안쪽 crate 하나와 wasm crate 하나).** 안쪽의 중간 타입을 `pub`으로 열 필요가 없고 manifest가 적습니다. 조회, 값 계산, 화면 모델, 상태 사이의 방향을 Cargo가 지키지 못해 소스를 읽는 검사를 따로 만들어야 하고, 부동소수 금지를 일부 모듈에만 걸기 어려워 택하지 않았습니다.
- **crate 세 개(안쪽 하나, `render`, `wasm`).** 같은 이유로 택하지 않았습니다.
- **crate 하나에 `wasm` feature.** "안쪽은 브라우저를 모른다"가 feature에 따라 달라집니다. `cargo test --all-features`가 네이티브 테스트에 `wasm-bindgen`을 넣습니다.
- **데이터를 JS 객체로 받기.** TypeScript 엔진과 같고 번들러로 JSON을 가져온 쪽에 편합니다. 큰 데이터를 경계 너머로 하나씩 읽고, 정수가 JS 숫자를 거치고, 복사 규칙이 따로 필요하고, 입력의 타입이 `unknown`이 되어 택하지 않았습니다. 객체를 가진 쪽은 `JSON.stringify`를 한 번 부릅니다.
- **`#[wasm_bindgen]` 구조체로 오류 던지기.** 손으로 쓰는 JS 없이 `instanceof`로 가릴 수 있습니다. `Error`가 아니고 `stack`이 없어 택하지 않았습니다.
- **손으로 쓴 JS 진입점으로 감싸기.** `class QueryError extends Error`를 쓸 수 있습니다. 메서드가 Rust, JS, `.d.ts` 세 곳에 적혀 손으로 맞춰야 하고 그 코드는 clippy와 Cargo 밖이라 택하지 않았습니다.
- **`tsify`로 TypeScript 타입 만들기.** derive 하나로 타입과 변환을 함께 얻습니다. 그 derive가 wasm-bindgen 코드를 만들어 안쪽 crate가 wasm-bindgen에 의존하게 되므로 택하지 않았습니다.
- **엔진이 듣는 쪽을 가지고 알림 trait로 부르기.** 엔진이 `&mut self`를 쥔 채 밖을 부르게 되어, 다시 들어오는 호출과 던지는 듣는 쪽의 문제가 안쪽으로 들어옵니다.
- **`Engine<S: Scene>`.** 위 "포트와 DI".
- **시계, 글자 재기, 움직임 줄이기, 조회를 trait로.** 위 "포트와 DI"의 표.
- **`rust_decimal`, `bigdecimal`.** 위 "소수". `bigdecimal`은 큰 정수 crate까지 wasm에 넣습니다.
- **`wasm-bindgen-test`로 브라우저 안에서 테스트.** 위 "테스트".

## 지금 정하지 않은 것

- API의 이름과 인자. 각 기능 이슈
- 렌더러의 프레임 시간과 Chrome 밖의 브라우저에서의 모양. 렌더러를 만드는 이슈에서 확인 페이지로 봄
- 브라우저 안의 자동 검사. 위 "렌더러"의 "테스트와 확인 페이지"
- 비율 자릿수의 한도. 이슈 #104
