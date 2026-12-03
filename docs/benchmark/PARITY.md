# 두 엔진의 기능 동등성

이슈 [#228](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/228)의 결과물입니다. 두 엔진이 같은 일을 하는지, 다른 곳은 어디인지를 근거와 함께 적습니다. #6의 측정 결과를 읽을 때 이 문서를 기준으로 씁니다. 이미 있는 결정은 옮겨 적지 않고 연결합니다.

## 요약

| 영역 | 같은 것 | 다른 것 | 근거 |
|---|---|---|---|
| 공개 API | 진입점의 이름, `Matrix`, `View`, `Engine`의 메서드와 getter, 상태와 taxonomy와 큐브 모델의 키, 큐브 모델의 `view` | 남긴 차이 표의 것. `./query`의 `View`에 `cube()`가 없음 | `tests/parity/api.test.mjs` |
| 조회 결과 | 계약 사례 140개 모두 | 없음 | 두 엔진의 계약 테스트 |
| 화면 | 블록, 틀, 막대, 흐린 블록, 정면의 글자, 처음 시점 | 축 제목의 굵기와 1 CSS 픽셀쯤의 자리 | #194, `RUST_ENGINE.md` "축의 제목" |
| 확인 페이지 | 조작, 범례, 계좌, 단면 26개의 표와 각주 | Rust 페이지의 덧층 `#rust` | 아래 "확인 페이지" |

## 공개 API

`tests/parity/api.test.mjs`가 두 엔진을 함께 가져와 견줍니다. `pnpm test`에서 Rust 패키지를 빌드한 뒤에 돕니다([REPOSITORY.md](../architecture/REPOSITORY.md) "테스트와 CI").

- **견주는 것.** 진입점이 내보내는 이름, 계약 데이터로 만든 `Matrix`, `View`, `Engine`의 메서드와 getter, `engine.state`와 `matrix.taxonomy`와 `engine.cube`의 키입니다. 메서드와 getter는 이름과 함께 그 둘 중 무엇인지도 견줍니다. 한 엔진에서 getter가 메서드로 바뀌면 실패합니다. 이름이 `__`로 시작하는 것은 wasm-bindgen이 안에서 쓰는 것이라 견주지 않습니다.
- **허용하는 차이.** [RUST_ENGINE.md](../architecture/RUST_ENGINE.md) "TypeScript 엔진과 같은 공개 API"의 남긴 차이 표에 있는 것만 허용합니다. 이 표에 없는 차이가 생기면 테스트가 실패합니다.
- **#228에서 찾은 차이 둘.**
  - Rust의 `.` 진입점은 `Engine`, `Matrix`, `View` class를 값으로 내보냅니다. wasm-bindgen이 만드는 것이라 남긴 차이 표에 더했습니다.
  - TypeScript의 큐브 모델에는 `view`가 있고 Rust에는 없었습니다. 버그로 보고 #237로 나눠 고쳤습니다. 이제 "the cube has the same keys in both engines"가 큐브 모델의 키에 차이가 없다고 단언합니다. 값은 #237에서 더한 두 테스트가 봅니다. "the cube of an engine holds the view it shows, the same in both engines"는 같은 보기에서 두 엔진의 `engine.cube.view`가 같은지 봅니다. "a cube without accounts holds the whole view in both engines"는 계좌가 없는 큐브도 전체 보기를 담는지 봅니다.
- **견주지 않는 것.** 인자와 결과의 타입은 이 테스트가 보지 않습니다. 결과의 값은 아래 계약 사례가 봅니다. Rust 선언의 모양은 `engines/rust/test/types.test.mjs`가 봅니다.
- Rust의 조회만 쓰는 진입점(`./query`)은 `.`에서 `createEngine`과 `Engine`을 뺀 이름을 내보냅니다. 그 진입점의 `Matrix`도 TypeScript와 견주고, `View`는 큐브 모델이 없으므로 `cube()`만 없어야 합니다. 같은 테스트가 확인합니다.
- 테스트는 만든 Rust 객체를 끝에서 `free()`로 풉니다([RUST_ENGINE.md](../architecture/RUST_ENGINE.md) "만들고 없애기").

## 조회 결과

두 엔진은 `tests/contract/data/`를 조회해 `tests/contract/cases.json`의 기대 결과를 모두 돌려줍니다. 기대 결과는 [QUERY.md](../data/QUERY.md)와 [CELL_VALUE.md](../view/CELL_VALUE.md)에서 손으로 적은 것입니다.

| 사례의 종류 | 수 | TypeScript 테스트 | Rust 테스트 |
|---|---|---|---|
| `cell` | 24 | `test/cell.test.ts` | `test/cell.test.mjs`, `crates/query/tests` |
| `diff` | 16 | `test/diff.test.ts` | `test/diff.test.mjs`, `crates/query/tests` |
| `display` | 92 | `test/display.test.ts` | `test/display.test.mjs`, `crates/view/tests` |
| `display_table` | 8 | `test/display-table.test.ts` | `test/display.test.mjs`, `crates/view/tests` |

- 수는 이 문서를 쓴 때의 `cases.json`에서 센 것입니다. `node -e "const c=require('./tests/contract/cases.json').cases;const m={};for(const x of c)m[x.query.type]=(m[x.query.type]||0)+1;console.log(c.length,m)"`로 다시 셉니다.
- **계약 밖의 조회.** `grid`, `diffGrid`, `slice`, `situations`, 큐브 모델은 계약 사례가 없습니다. 각 엔진이 자기 테스트로 확인합니다. `slice`는 아래 "확인 페이지"에서 실제 데이터로 두 엔진의 표가 같음을 한 번 보았습니다. 계약에 더할지는 정하지 않았습니다.

## 화면

#194에서 두 확인 페이지를 날짜 2026-12-02, 기본 계좌, 1280 × 800(픽셀 비율 2)으로 띄워 여덟 보기를 견주었습니다. 결과와 스크린샷은 #194의 comment에 있습니다.

- 같은 것은 블록의 색, 빛, 모양, 자리, 틀, 막대, 구, 빛무리, 흐린 블록, 정면의 칸 글자와 테두리와 각주 번호와 이름, 처음 시점입니다.
- 남긴 차이는 축 제목이 Rust에서 조금 굵고 자리가 1 CSS 픽셀쯤 어긋나는 것입니다. 까닭은 [RUST_ENGINE.md](../architecture/RUST_ENGINE.md) "축의 제목"에 있습니다.

## 확인 페이지

#228에서 두 확인 페이지의 개발 서버를 ego lite(Chrome 158, macOS arm64)로 열어 DOM을 견주었습니다. 날짜는 `?date=2026-01-01`입니다.

- 조작 줄의 입력, 선택, 버튼, 범례의 글, 축의 고르기, 계좌의 이름이 같았습니다.
- Rust 페이지에만 있는 것은 무대의 덧층 `#rust`입니다. 상태 글(`#status`), 문제 글(`#problem`), `?canvas=` 링크 넷, `블록 없는 칸 고르기`와 `선택 지우기` 버튼입니다. #205에서 Rust 페이지만의 시험으로 남긴 것입니다.
- 그 날짜에 단면으로 고를 수 있는 모든 축의 모든 자리(26개)를 정면으로 열어 단면의 표와 각주의 글을 견주었습니다. 26개 모두 같았습니다.
- 두 페이지의 HTML과 CSS의 차이, 그 차이를 측정에서 다루는 법은 [METHOD.md](METHOD.md) "측정 대상"에 있습니다.

## 측정에 닿는 차이

같은 일을 하지만 하는 방법이 달라 측정 값에 닿는 차이입니다. 측정 결과를 읽을 때 이 차이를 함께 봅니다.

| 차이 | TypeScript | Rust | 닿는 측정 |
|---|---|---|---|
| 렌더러 | Three.js | `web-sys`로 WebGL2를 직접 부름([RUST_ENGINE.md](../architecture/RUST_ENGINE.md) "렌더러") | 배포 크기, 로딩, 렌더링 |
| 붙일 때의 일 | 환경 맵을 `PMREMGenerator`로 다른 render target에 그림 | 환경 맵 없음 | 로딩 |
| 띄우기 | 없음 | `init()`으로 wasm을 받고 컴파일함 | 배포 크기, 로딩 |
| 데이터를 넣는 법 | 페이지가 JSON을 `import.meta.glob`으로 가져와 묶음에 넣음 | 패키지의 `./data` 모듈을 가져옴 | 배포 크기, 로딩 |
| 데이터를 받는 법 | 받은 값을 그대로 읽음 | 받은 값을 `JSON.stringify`로 글자로 바꿔 Rust가 읽음([RUST_ENGINE.md](../architecture/RUST_ENGINE.md) "받는 데이터") | 로딩 |
| 경계를 건너는 값 | 같은 객체 | 읽을 때마다 복사한 새 객체 | 상호작용 |
| 움직임의 시계 | 이벤트를 처리하는 안에서 켬 | 첫 `requestAnimationFrame`에서 켬([METHOD.md](METHOD.md) "상호작용") | 상호작용 |
| 그리기 호출의 수 | 탐침에서 페이지를 연 때부터 첫 그리기 호출 뒤 1초까지 110번 | 같은 구간에서 16번 | 렌더링 |
| 확인 페이지 | 덧층 없음 | 덧층 `#rust`와 상태 글 | 로딩, 상호작용 |

- 움직임의 길이는 두 엔진 모두 450ms입니다. 정면에서 자동 회전을 멈추는 것도 같습니다([METHOD.md](METHOD.md) "렌더링").
- 그리기 호출의 수는 한 번 본 값입니다. #232가 프레임마다 다시 셉니다.
