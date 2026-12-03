# 두 엔진을 재는 방법

이슈 [#227](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/227)의 결과물입니다. #6(두 엔진 비교)의 측정이 따를 대상, 측정 항목의 시작과 끝, 환경, 반복, 원자료, 코드의 위치를 정합니다. 이 문서는 측정 결과를 담지 않습니다. 결과는 각 측정 이슈와 `RESULTS.md`(#235)에 남습니다.

## 결정

| 항목 | 결정 |
|---|---|
| 측정 대상 | 두 확인 페이지(`engines/typescript/check/`, `engines/rust/check/`)의 배포 빌드 |
| 페이지의 인수 | `?date=2026-01-01`. 나머지는 기본값(기본 계좌, 어두운 테마, 투명 배경, 전체 보기) |
| 재는 코드를 넣는 법 | CDP의 `Page.addScriptToEvaluateOnNewDocument`로 페이지의 스크립트보다 먼저 넣음. 페이지와 엔진은 고치지 않음 |
| 브라우저 | ego lite(Chromium). 버전은 원자료에 적음 |
| 창 | CSS 1280 × 800, 픽셀 비율 2. CDP `Emulation.setDeviceMetricsOverride`로 고정 |
| 서버 | 측정 도구의 로컬 서버. 엔진마다 포트를 따로 둠. `.js`, `.wasm`, `.html`을 gzip으로 보내고 `.wasm`은 `application/wasm`으로 보냄. COOP와 COEP 헤더를 보냄. 배포처럼 `assets/`는 1년 `immutable`, 나머지는 `no-cache`로 캐시하고, 파일마다 `ETag`를 보내 같으면 304로 답함 |
| 반복 | 조건마다 엔진별 20번. 엔진을 번갈아 잼. 차이는 bootstrap 95% 신뢰 구간으로 판단 |
| 보고하는 값 | 중앙값과 사분위 범위. 프레임처럼 값이 많은 것은 p95도. 모든 원값을 원자료에 남김 |
| 원자료 | 측정 항목마다 JSON 파일 하나. `docs/benchmark/raw/` |
| 측정 도구 | `tools/benchmark/` |
| 결과 문서 | `docs/benchmark/RESULTS.md`(#235) |

## 측정 대상

두 확인 페이지는 #205부터 같은 URL 인수와 같은 배치를 씁니다. 같은 창에서 canvas의 CSS 크기가 같으므로 두 엔진이 같은 크기의 그림을 그립니다.

두 페이지가 다른 곳은 아래와 같습니다. `engines/typescript/check/index.html`과 `engines/rust/check/index.html`을 견주어 찾았습니다.

| 다른 곳 | Rust 페이지 | 측정에서 다루는 법 |
|---|---|---|
| 무대 왼쪽 위의 덧층 `#rust` | 상태 글, 문제 글, `?canvas=` 링크 넷, 버튼 둘. 덧층은 `pointer-events: none`이고 링크와 버튼만 포인터를 받음 | 누르거나 가리킬 칸은 덧층에서 먼 곳을 고름. 측정 도구가 그 자리에서 `document.elementFromPoint`가 canvas인지 두 페이지 모두 확인함 |
| 상태 글 | 불러오는 동안 `불러오는 중`, 붙은 뒤 `attached`로 바꿈 | 엔진이 아닌 페이지의 일로 봄. 글을 한 번 바꾸는 DOM 일이라 로딩에서 따로 빼지 않고, 결과에 이 차이를 적음 |
| canvas의 속성 | `width="640" height="480"` | 기본 배치에서는 두 엔진 모두 CSS 크기와 픽셀 비율로 그림의 크기를 정하므로 같은 크기가 됨. 측정 도구가 붙은 뒤 두 canvas의 `width`, `height`가 같은지 확인함 |
| 더 있는 CSS | `canvas.unstyled`, `canvas.padded`, `#rust` | `?canvas=`를 쓰지 않으므로 앞의 둘은 쓰이지 않음 |

- 각 페이지는 자기 엔진의 Vite 설정으로 `vite build`를 합니다. Rust 페이지는 먼저 `engines/rust/scripts/build-package.mjs`로 배포 빌드의 패키지를 만듭니다.
- 날짜는 오늘이 아니라 `2026-01-01`로 고정합니다. 날마다 보이는 칸이 달라지면 측정을 되풀이할 수 없습니다. 데이터는 측정한 커밋의 `data/`입니다.
- 예제(#5)는 기다리지 않습니다. 예제가 생겨도 엔진을 재는 대상은 확인 페이지입니다. 예제의 UI 코드가 두 쪽에서 다르면 엔진의 차이와 섞이기 때문입니다.
- 확인 페이지에는 엔진 말고도 범례, 표, 조작 줄의 코드가 있습니다. 두 페이지의 이 코드는 같은 일을 하지만 같은 코드는 아닙니다(TypeScript와 JS). 배포 크기는 이 몫을 나눠 셉니다(아래 "배포 크기").

## 재는 코드

측정 도구가 페이지를 열기 전에 CDP로 스크립트 하나를 넣습니다. 스크립트는 브라우저의 함수를 감싸 시각을 남깁니다. 두 엔진의 코드와 두 페이지를 고치지 않으므로 두 쪽이 같은 코드로 재입니다.

| 감싸는 것 | 남기는 것 |
|---|---|
| `HTMLCanvasElement.prototype.getContext`에 `'webgl2'` | 엔진이 canvas에 붙기 시작한 때 |
| `WebGL2RenderingContext.prototype.bindFramebuffer` | 그리는 곳이 canvas인지 다른 render target인지. 문맥마다 처음은 canvas이고, `null`이 아닌 framebuffer를 묶은 동안만 다른 곳으로 봄. Rust 렌더러는 `bindFramebuffer`를 부르지 않고 늘 canvas에 그림 |
| `WebGL2RenderingContext.prototype`의 `drawArrays`, `drawElements`, `drawArraysInstanced`, `drawElementsInstanced` | 그리기 호출의 시각과 수 |
| `window.requestAnimationFrame` | 콜백마다 시작과 끝의 시각 |
| `WebAssembly.instantiateStreaming`, `WebAssembly.instantiate` | wasm을 띄우기 시작한 때와 끝난 때. Rust의 glue가 부름 |
| `document`의 capture 단계 입력 이벤트(`pointerdown`, `pointerup`, `click`, `input`, `change`, `pointermove`) | 이벤트의 `timeStamp` |
| `#tip`의 `class`를 보는 `MutationObserver` | tooltip이 보인 때(`shown`이 붙은 때) |

- 감싸는 함수는 시각을 적는 일만 합니다. 그리기 호출 하나에 `performance.now()` 하나가 더해집니다. 엔진마다 그리기 호출의 수가 다르므로(탐침에서 페이지를 연 때부터 첫 그리기 호출 뒤 1초까지 TypeScript 110번, Rust 16번) 이 몫은 두 쪽에 같지 않습니다. 측정 도구(#229)가 감싼 것과 감싸지 않은 것의 차이를 한 번 재서 원자료에 적습니다. 호출 하나에 수십 ns이므로 첫 프레임에서도 타이머의 해상도보다 작을 것으로 봅니다(재지 않은 추정).
- 시각은 모두 페이지의 `performance.now()`입니다. 0은 탐색 시작입니다. 교차 출처 격리가 없으면 Chromium이 `performance.now()`를 약 100µs 단위로 거칠게 하므로, 서버가 COOP와 COEP 헤더를 보내고 원자료에 `crossOriginIsolated`를 적습니다.
- CDP `Emulation.setEmulatedMedia`로 `prefers-reduced-motion`을 `no-preference`로 고정합니다. 두 엔진 모두 이 값이 `reduce`이면 움직임을 건너뜁니다.
- 브라우저를 조작하는 입력은 실제 입력 이벤트(CDP `Input.dispatch*`)로 보냅니다. 요소의 `click()`을 부르면 브라우저가 입력을 처리하는 시간이 빠집니다.

## 측정 항목

### 배포 크기

이슈 #230입니다. 브라우저 없이 빌드 결과의 파일로 잽니다.

- 파일마다 원래 크기, gzip(수준 9), brotli(수준 11)를 잽니다. 압축은 Node의 `zlib`으로 하고 Node, zlib, brotli의 버전과 각 페이지를 빌드한 Vite의 버전을 원자료에 적습니다. 원본 지도(`.map`)는 세지 않습니다.
- 내려받는 크기는 "로딩"이 여는 것과 같은 배포 빌드(`page` 조건)에서 잽니다. 측정 서버가 같은 수준 9의 gzip으로 보내므로, 브라우저가 받는 크기는 원자료의 `gzip`과 같습니다(#230에서 ego lite의 Resource Timing으로 파일마다 확인).
- **몫을 나누는 법(#230).** 같은 페이지를 한 번 더 빌드하되, rolldown의 `codeSplitting` 그룹으로 데이터(`data/`), Three.js, 엔진(TypeScript `src/`, Rust 패키지의 JS glue)을 각자 다른 청크로 냅니다(`shares` 조건). 몫은 모듈이 저장소의 어느 경로에 있는지로 정합니다(`tools/benchmark/size.mjs`의 `shareOfModule`). 빌드가 파일을 쓸 때 청크는 그 안의 모듈로, wasm 같은 asset은 원래 파일로 몫을 적습니다. 한 파일에 몫이 섞이면 멈춥니다. html과 남은 entry 청크는 페이지입니다. 엔진의 몫은 TypeScript가 `engine`과 `three`의 합, Rust가 `engine`(glue와 wasm)입니다.
- 이렇게 나누면 청크 사이의 import와 export가 더해져 합이 배포 빌드와 조금 다릅니다. 그래서 전체는 `page`에서, 몫은 `shares`에서 읽습니다. sourcemap으로 나누는 길은 쓰지 않았습니다. JSON 데이터 모듈과 Vite의 modulepreload polyfill이 지도에 없어 데이터의 몫을 가를 수 없었습니다.
- **조회만 쓰는 묶음(`query` 조건).** 조회만 쓰는 프로젝트가 가져올 이름을 entry 하나에 모아 페이지와 같은 설정(Vite 기본, 압축)으로 묶습니다. Rust는 `./query` 진입점의 `default`, `createMatrix`, `createView`, 오류 둘이고, TypeScript는 `src/query`와 `src/view`에서 같은 이름을 가져옵니다. 데이터는 들지 않습니다.
- TypeScript는 같은 이름을 `src/index.ts`에서 가져온 묶음도 잽니다(`query-from-index` 조건). 엔진의 진입점이 렌더러도 내보내므로, 번들러가 Three.js의 일부를 남기는지 보려는 것입니다.

### 로딩

이슈 #231입니다. 페이지를 연 때부터 큐브가 처음 그려진 때까지입니다.

- **시작.** 탐색 시작(`performance.now()`의 0)입니다.
- **끝.** canvas에 블록을 그린 첫 호출입니다. 그리는 곳이 canvas일 때의 첫 인스턴스 그리기(`drawArraysInstanced`, `drawElementsInstanced`)입니다. 두 엔진 모두 블록을 인스턴스로 그립니다. 탐침에서 두 엔진 모두 `attach` 안에서 첫 프레임을 바로 그렸고 `requestAnimationFrame`을 기다리지 않았습니다.
- 첫 그리기 호출을 끝으로 쓰지 않는 까닭입니다. TypeScript 엔진은 붙을 때 `PMREMGenerator.fromScene(RoomEnvironment)`로 환경 맵을 다른 render target에 그리고(`engines/typescript/src/renderer/scene.ts`), 블록 전에 배경만 그릴 수도 있습니다. 첫 그리기 호출은 나누어 남기는 때로만 씁니다.
- GPU가 그림을 마친 때와 화면에 보인 때는 재지 않습니다.
- **나누어 남기는 때.** 원자료의 `values`에 아래를 ms로 남깁니다. 0은 탐색 시작입니다(`tools/benchmark/items/loading.mjs`).

| 값 | 때 |
|---|---|
| `downloaded` | 블록을 그리기 전에 받은 마지막 스크립트나 wasm을 다 받은 때(Resource Timing의 `responseEnd`). 그런 파일이 없으면 멈춤 |
| `wasm` | wasm을 띄우는 호출 가운데 처음 성공한 호출이 끝난 때. glue는 `instantiateStreaming`이 실패하면 `instantiate`로 다시 띄움. wasm이 없는 TypeScript는 `null` |
| `context` | 엔진이 canvas에 붙기 시작한 때(`getContext`) |
| `firstDraw` | 종류를 가리지 않은 첫 그리기 호출 |
| `blocks` | 끝. canvas에 블록을 그린 첫 호출 |
| `resources` | 받은 파일마다 경로, 시작, 끝, `transferSize` |

- 받은 뒤부터 붙기 전까지에는 데이터 합치기와 엔진 만들기가 함께 듭니다(TypeScript는 스크립트의 실행도). 이 둘은 나누지 않았습니다(#231). 나누려면 두 페이지에 `performance.mark`를 넣어야 하는데, 그러면 "페이지와 엔진은 고치지 않음"을 어깁니다. 탐침에서 이 구간은 두 엔진 모두 20ms 안팎이었습니다. wasm 컴파일은 페이지를 고치지 않고 재는 코드로 나눕니다.
- **조건.** 아래 넷을 각각 잽니다.

| 조건 | 원자료의 이름 | 캐시 | 네트워크 | CPU |
|---|---|---|---|---|
| 처음 열기 | `cold` | 끔 | 늦추지 않음 | 1배 |
| 다시 열기 | `warm` | 켬 | 늦추지 않음 | 1배 |
| 느린 네트워크 | `slow-network` | 끔 | 지연 150ms, 받기 1,638,400bit/s, 보내기 768,000bit/s | 1배 |
| 느린 CPU | `slow-cpu` | 끔 | 늦추지 않음 | 4배 |

- 캐시는 CDP `Network.setCacheDisabled`, 네트워크는 `Network.emulateNetworkConditions`, CPU는 `Emulation.setCPUThrottlingRate`로 바꿉니다. 실행마다 셋을 모두 보내므로 앞 조건의 설정이 남지 않습니다(`tools/benchmark/drive.mjs`의 `browserFor`). 느린 네트워크의 수치는 이 문서가 정한 값이고, 특정 기기를 흉내 낸 것이 아닙니다.
- 매번 새로 탐색합니다. "다시 열기"는 같은 페이지를 세 번 연 뒤에 잽니다. 스크립트와 wasm의 컴파일 캐시는 한 번 열어서는 다 차지 않을 수 있기 때문입니다(확인하지 않은 추정). 엔진마다 포트가 달라 한쪽의 캐시가 다른 쪽에 닿지 않습니다.
- 실행 사이에 브라우저와 서버의 연결을 닫지 않습니다. 그래서 처음 열기도 앞 실행이 연 keep-alive 연결을 다시 쓸 수 있고, 연결을 여는 시간은 로딩에 들지 않습니다. 같은 기기 안의 연결이라 이 시간은 1ms보다 작을 것으로 봅니다(재지 않은 추정). 실제 배포에서 처음 여는 사용자는 DNS, TCP, TLS의 시간을 더 씁니다.
- 캐시가 쓰였는지는 `resources`의 `transferSize`로 봅니다. 다시 열기에서 스크립트와 wasm은 0이어야 합니다. 서버가 캐시 헤더를 보내지 않던 때(#229)에는 다시 열기도 파일을 모두 다시 받았습니다(#231의 탐침).

### 렌더링

이슈 #232입니다. 큐브를 한 번 그리는 데 든 CPU 시간입니다.

- **값.** 자동 회전 중 vsync 하나에 든 `requestAnimationFrame` 콜백의 시작부터 끝까지입니다. 한 vsync에 콜백이 여럿이면(같은 `time`) 더합니다. 엔진이 그 프레임에 한 계산과 WebGL 호출이 듭니다. GPU가 그리는 시간은 들지 않습니다.
- 프레임 간격은 쓰지 않습니다. 탐침에서 두 엔진 모두 p50 8.3ms였습니다. 120Hz 화면의 vsync에 묶인 값이라 두 엔진을 가르지 못합니다. 간격은 원자료에만 남깁니다.
- `#rotate`를 눌러 자동 회전을 켜고 1초를 버린 뒤 5초 동안 잽니다. 시작이 이 5초 안에 든 vsync를 셉니다.
- 보기는 둘입니다. 전체와 계좌 `general`의 단면입니다. 정면에서는 두 엔진 모두 자동 회전을 멈추므로 잴 프레임이 없습니다(`engines/typescript/src/renderer/renderer.ts`의 `syncSpin`, `engines/rust/crates/render/src/scene.rs`의 `set_spinning`). 측정 도구는 보기마다 프레임이 있는지 확인합니다.
- CPU는 1배와 4배입니다.
- 조건은 넷입니다. `full`, `full-slow-cpu`, `slice`, `slice-slow-cpu`입니다(`tools/benchmark/items/render.mjs`). 단면은 페이지의 URL 인수(`?view=slice&axis=account&id=general`)로 엽니다. 두 페이지는 모르는 인수를 조용히 무시하므로, 재기 전에 페이지의 `#axis`, `#member`, `#front`가 URL이 가리킨 보기를 보이는지 확인하고 아니면 멈춥니다. 단면에서는 표가 무대 옆에 나와 canvas가 좁아집니다. 두 페이지가 같이 좁아지므로 canvas 크기는 조건마다 두 엔진이 같은지 봅니다.
- 원자료의 `values`는 vsync마다의 `durations`(콜백 시간), `intervals`(앞 vsync와의 간격, 앞이 없으면 `null`), `draws`(canvas에 그린 호출 수), `offscreenDraws`(다른 render target에 그린 호출 수)와, 그 실행의 `median`, `p95`입니다. #232의 원자료에는 `offscreenDraws`가 없습니다. 그 뒤 한 번 재 보았을 때 두 엔진 모두 0이었습니다. 시간은 µs까지 남깁니다. 페이지의 시계(교차 출처 격리에서 5µs)보다 잘게 자르지 않습니다.
- 간격이 8.3ms 근처에 머물면 vsync에 묶인 것이고, 콜백 시간이 8.3ms를 넘어 간격이 늘면 CPU에 묶인 것입니다. 결과에 둘 가운데 어느 쪽인지 적습니다.
- GPU 시간은 재지 않습니다. WebGL에서 GPU 시간을 재는 `EXT_disjoint_timer_query_webgl2`는 브라우저에 따라 없고, 있어도 두 엔진의 코드에 넣어야 합니다.

### 상호작용

이슈 #233입니다. 사용자의 입력부터 화면이 바뀔 때까지입니다.

- **시작.** 조작마다 정한 입력 이벤트의 `timeStamp`입니다(아래 표). 체크박스 하나를 눌러도 `pointerdown`, `pointerup`, `click`, `input`, `change`가 차례로 나므로 하나를 정합니다. 페이지가 듣는 이벤트를 고릅니다.
- **입력 처리 안의 그리기.** 시작 뒤의 첫 그리기 호출입니다. 두 엔진 모두 상태가 바뀌면 이벤트를 처리하는 안에서 움직임의 처음(바뀌기 전과 같은 그림)을 바로 그립니다. 그래서 이 값은 화면이 바뀐 때가 아니라 입력을 처리한 비용입니다.
- **처음 바뀐 그림.** 시작 뒤 첫 `requestAnimationFrame` 콜백 안의 그리기 호출입니다. 움직임이 있는 조작에만 씁니다.
- **끝남.** 시작 뒤의 마지막 그리기 호출입니다. 이벤트를 처리하는 안의 그리기도 셉니다. 엔진이 250ms 동안 그리기도 `requestAnimationFrame`도 부르지 않으면 끝난 것으로 봅니다. 두 엔진 모두 쉬는 동안에는 프레임을 부르지 않습니다(탐침에서 0번).
- **움직임이 없는 조작.** 칸 고르기와 가리키기는 움직임을 만들지 않습니다. TypeScript는 선택만 바뀌면 이벤트를 처리하는 안에서 바로 그리고 `requestAnimationFrame`을 부르지 않습니다(`engines/typescript/src/renderer/renderer.ts`의 `reselect`). 그래서 이 두 조작에는 "처음 바뀐 그림"과 "움직임을 뺀 값"이 없고, 끝남은 위의 정의대로 마지막 그리기 호출입니다. 가리키기는 `#tip`이 보인 때도 함께 남깁니다.
- **움직임을 뺀 값.** 두 엔진의 움직임은 모두 450ms입니다(`engines/typescript/src/renderer/motion.ts`의 `MOVEMENT_MS`, `engines/rust/crates/render/src/motion.rs`의 `DURATION`). 다만 시계를 켜는 때가 다릅니다. TypeScript는 이벤트를 처리하는 안의 `performance.now()`에서, Rust는 첫 `requestAnimationFrame`의 시각에서 셉니다. 도구는 이 값을 계산하지 않고 "처음 바뀐 그림"이 든 프레임의 시각(`firstFrameTime`)을 남깁니다. 결과에서 각 엔진의 시계가 켜진 때로 450ms를 뺍니다. 처음 정한 "끝남 − 프레임 시각 − 450ms"는 쓰지 않습니다(#233). 프레임 시각은 프레임이 시작한 때라서 이벤트보다 앞설 수 있습니다. Chromium은 입력을 프레임의 처음에 처리하고, 이벤트 처리가 길면 콜백이 늦게 돌아도 앞선 시각을 받습니다. 탐침에서 TypeScript의 단면 고르기는 이벤트 뒤 36ms에 돈 콜백이 이벤트보다 2.9ms 앞선 시각을 받았습니다.
- 조작은 아래와 같습니다. 각 조작 전에 페이지를 같은 상태로 되돌립니다. 조작마다 페이지를 새로 열고, 준비한 보기는 URL 인수로 엽니다. 열린 보기가 URL과 같은지 확인한 뒤, 250ms 동안 그리기와 프레임이 없을 때까지 기다리고 조작합니다.

| 조작 | 움직임 | 준비 | 시작 이벤트 |
|---|---|---|---|
| 단면 고르기 | 있음 | 전체 보기 | `#axis`를 계좌로 바꾼 `change`. 두 페이지 모두 이 바꿈에서 첫 계좌의 단면으로 감 |
| 정면 보기 | 있음 | 첫 계좌의 단면 | `#front`의 `change` |
| 되돌리기 | 있음 | 첫 계좌의 정면 | `#back`의 `click` |
| 계좌 빼기 | 있음 | 전체 보기 | 계좌 체크박스 하나를 끈 `change` |
| 칸 고르기 | 없음 | 첫 계좌의 정면 | 칸 하나를 누른 `pointerup` |
| 가리키기 | 없음 | 첫 계좌의 정면 | 칸 위로 옮긴 `pointermove` |

- 원자료의 조건 이름은 차례로 `slice`, `front`, `back`, `account`, `select`, `hover`입니다(`tools/benchmark/items/interaction.mjs`). 원자료의 `values`는 시작 이벤트의 시각(`start`)과, 시작 뒤의 ms인 `inHandler`(입력 처리 안의 그리기), `firstFrame`(처음 바뀐 그림), `firstFrameTime`(그 프레임의 시각), `end`(끝남), `tip`(`#tip`이 보인 때)입니다. 해당하지 않는 값은 `null`입니다. `inHandler`는 시작 뒤의 첫 그리기가 프레임 밖일 때만 남기고, 첫 그리기가 프레임 안이면 `null`입니다. `tip`은 가리키기와 칸 고르기에서 남깁니다. 칸 고르기에서는 누를 때 숨은 `#tip`이 뗀 뒤 다시 보인 때입니다.
- 단면 고르기는 ego의 `selectOption`으로 `#axis`를 바꿉니다. 체크박스와 `#back`은 ego의 `click`으로 누릅니다. 칸을 고르고 가리키는 포인터는 CDP `Input.dispatchMouseEvent`로 보냅니다.
- 조작 뒤에는 시작 이벤트와 그 뒤의 그리기가 기록되기를 먼저 기다린 뒤 250ms 쉬기를 기다립니다. 조작 전에 이미 쉬고 있었으므로, 이 순서가 없으면 페이지가 답하기 전에 끝났다고 볼 수 있습니다. 기다림은 10초를 넘기면 멈춥니다.
- 포인터는 매 조작 전에 `#axis` 위로 옮겨 canvas 밖에 둡니다. 칸은 canvas의 너비 40%, 높이 60% 자리입니다. 2026-01-01의 `general` 정면에서 두 엔진 모두 그 자리에 블록이 있습니다. canvas의 가운데는 블록이 없는 칸이라 두 엔진 모두 답하지 않습니다. 칸 고르기는 포인터를 먼저 그 자리에 두고 쉬게 한 뒤 누르고 뗍니다. 그때 `#tip`이 보이지 않으면 멈춥니다. 두 조작 모두 시작 뒤에 `#tip`이 보이지 않으면 멈춥니다.
- 단면 고르기는 `#member`의 바꿈으로 재지 않습니다. `#axis`를 바꾸는 처리가 `#member`를 첫 계좌로 채우고 그 단면을 바로 부르므로(`engines/typescript/check/main.ts`, `engines/rust/check/main.js`의 `axisBox` 처리), 이어서 `#member`를 첫 계좌로 바꿔도 값이 같아 `change`가 나지 않습니다.
- 계좌 체크박스의 `change`를 듣는 곳이 두 페이지에서 다릅니다. TypeScript 페이지는 체크박스마다 듣고, Rust 페이지는 `#accounts` 하나에서 듣습니다(`showAccounts`). 시작 시각은 capture 단계에서 `document`가 받은 체크박스의 `change`의 `timeStamp`이므로 두 쪽이 같은 이벤트를 씁니다. 듣는 곳의 차이는 결과에 적습니다.
- Event Timing API는 쓰지 않습니다. 16ms보다 짧은 이벤트를 남기지 않아서, 탐침에서 단면 고르기가 하나도 남지 않았습니다.
- 두 엔진의 움직임 길이가 같은지 먼저 확인하고, 다르면 결과에 적습니다.

### 기능 동등성

이슈 #228입니다. 재지 않고 문서와 테스트로 정리합니다. 공개 API, 계약 사례, 화면, 확인 페이지의 차이를 근거와 함께 적습니다.

### 개발 경험

이슈 #234입니다.

- 세는 값은 코드 줄 수(소스와 테스트를 나눔), 테스트 수, 의존 패키지와 crate 수, 빌드와 테스트 시간, 이슈와 PR 수입니다. `pnpm benchmark dev`가 모두 세고, 세는 법은 `tools/benchmark/items/dev.mjs`에 있습니다.
- 줄 수는 `git ls-files`에 든 파일의 빈 줄이 아닌 줄입니다. 엔진마다 소스, 테스트, 확인 페이지, 도구(설정 파일과 빌드 스크립트)로 나눕니다. 릴리스 스크립트(`engines/rust/scripts/release.mjs`)는 TypeScript 쪽에 짝이 없어 세지 않습니다. Rust 파일 안의 `#[cfg(test)]`부터 끝까지는 테스트로 셉니다. 이 `#[cfg(test)]`가 파일을 끝내는 inline 모듈이 아니면 잘못 셀 수 있어 멈춥니다.
- 테스트 수는 엔진의 테스트 명령(TypeScript는 엔진 폴더의 `pnpm test`, Rust는 루트의 `pnpm run test:rust`)이 찍은 `node --test`의 `ℹ tests`와 `cargo test`의 passed, failed, ignored를 더한 값입니다.
- 의존은 TypeScript가 엔진 폴더의 `pnpm list --json --depth Infinity`, Rust가 crate의 `Cargo.toml`과 `Cargo.lock`입니다. 직접 쓰는 것의 이름과, 모두 몇 개를 받는지를 적습니다. Rust 페이지를 만드는 npm 도구(wasm-pack, Vite)는 루트에 있어 따로 세지 않습니다.
- 빌드 시간은 확인 페이지의 배포 빌드입니다. Rust는 `build-package.mjs`와 `vite build`를 더합니다. 테스트 시간은 위의 테스트 명령입니다.
- 시간은 4번 재서 처음 한 번을 버리고 나머지 3번의 중앙값을 씁니다. 처음 한 번이 캐시를 데우므로 중앙값은 캐시가 데워진 상태의 시간입니다. 4번 모두 원자료에 남깁니다.
- 이슈 수는 #3과 #4 아래 sub-issue를 끝까지 따라가 센 것입니다(부모는 빼고). PR 수는 그 이슈들을 닫은 PR(병합된 것)을 한 번씩 센 것입니다. 병합하지 않은 PR과 부모만 닫은 PR은 세지 않습니다. `gh`로 읽습니다.
- 어려웠던 점은 #3, #4와 그 sub-issue의 comment에서 결정이 바뀌거나 되돌린 일을 모아 이슈 #234의 comment에 적고, 근거가 되는 이슈나 PR을 연결합니다.

## 환경

측정한 기기와 소프트웨어를 원자료의 머리에 적습니다. 지금 기기는 아래와 같습니다.

| 항목 | 값 |
|---|---|
| 기기 | MacBook Pro(Mac17,6), Apple M5 Max, CPU 코어 18, GPU 코어 40, 메모리 128GB |
| 화면 | 내장 Liquid Retina XDR. 탐침에서 `requestAnimationFrame` 간격이 8.3ms(120Hz) |
| 브라우저 | ego lite(Chromium). 탐침의 user agent는 `Chrome/158.0.0.0` |

- 전원에 연결하고 잽니다. 원자료에 전원 상태를 적습니다.
- 측정하는 동안 다른 탭과 무거운 프로그램을 닫습니다. 닫지 못한 것은 적습니다.
- 원자료의 머리에 적는 것입니다. 커밋, 브라우저의 user agent와 버전, Node 버전, 기기, 창 크기, 픽셀 비율, 전원, 조건, 반복 횟수, 측정한 날짜와 시각입니다.

## 반복과 통계

- 조건마다 엔진별 20번 잽니다. 두 엔진을 번갈아 잽니다(TypeScript, Rust, TypeScript, …). 시간이 지나며 기기가 데워지는 영향이 한쪽에 몰리지 않게 하려는 것입니다.
- 값을 버리지 않습니다. 첫 번째 값이 달라 보여도 원자료에 남깁니다.
- 결과에는 중앙값과 사분위 범위(25%와 75%)를 씁니다. 20번에서 p95는 19번째 값이라 최댓값과 거의 같고 흔들리므로 쓰지 않습니다. 최댓값은 따로 적습니다.
- 렌더링은 반복마다 프레임이 수백 개입니다. 반복마다 프레임의 중앙값과 p95를 구한 뒤, 그 값들의 반복 사이 중앙값과 사분위 범위를 씁니다.
- 두 엔진의 차이는 중앙값의 차이에 bootstrap 95% 신뢰 구간(다시 뽑기 10,000번)을 붙여 씁니다. 구간이 0을 품으면 차이가 있다고 쓰지 않습니다.
- 사분위는 정렬한 값 사이를 선형으로 잇는 방법으로 구합니다. bootstrap은 seed를 고정해, 같은 원자료에서 늘 같은 구간을 냅니다(#235). 계산은 `tools/benchmark/results.mjs`에 있습니다.

## 원자료

측정 항목마다 JSON 파일 하나를 `docs/benchmark/raw/`에 둡니다. 이름은 `<항목>-<YYYY-MM-DD>.json`입니다.

```json
{
  "env": { "commit": "…", "userAgent": "…", "node": "…", "device": "…", "viewport": [1280, 800], "dpr": 2, "power": "AC", "measuredAt": "…" },
  "conditions": { "…": "…" },
  "runs": [
    { "engine": "typescript", "trial": 1, "condition": "…", "values": { "…": 0 } }
  ]
}
```

- `values`의 이름과 단위(밀리초, 바이트)는 각 측정 이슈가 정하고 그 이슈의 comment와 결과 문서에 적습니다.
- 원자료는 손으로 고치지 않습니다. 다시 재면 새 파일을 만듭니다.
- 숫자만 든 목록은 한 줄에 씁니다. 렌더링의 프레임처럼 값이 수백 개인 목록이 파일을 길게 만들지 않게 하려는 것입니다.

## 코드의 위치

- 측정 도구는 `tools/benchmark/`에 둡니다. 도구는 두 엔진을 가져오지 않습니다. 각 엔진의 확인 페이지를 그 엔진의 설정으로 빌드하고, 브라우저로 띄워 잽니다. 그래서 "두 엔진은 서로 의존하지 않음"과 "예제는 엔진 하나에만 의존"에 닿지 않습니다([REPOSITORY.md](../architecture/REPOSITORY.md) "의존 방향").
- 브라우저로 재는 일은 `pnpm test`에 넣지 않습니다. 브라우저가 있어야 하고, 값이 기기에 따라 달라 통과와 실패를 정할 수 없습니다. 도구 안의 계산(통계, 원자료의 모양)은 `pnpm test`가 검사합니다.
- 그 검사는 `tests/benchmark/`에 둡니다(#229). 루트의 `tests/` 아래 검사는 모두 `pnpm test`가 돌립니다([REPOSITORY.md](../architecture/REPOSITORY.md) "테스트와 CI"). 서버의 헤더와 압축, 재는 코드(가짜 WebGL과 DOM 위에서), 조건마다 보내는 CDP 명령, 로딩의 값, 실행 순서, 원자료의 모양과 파일 이름, 페이지 확인, 명령의 인수와 항목 목록, 결과 줄 읽기, dirty와 전원 판단을 봅니다.
- 브라우저와 빌드가 있어야 도는 부분(`build.mjs`, `drive.mjs`, 각 항목의 `measure`, 이를 잇는 `run.mjs`)은 `pnpm test`에 넣지 않습니다. 명령을 실제로 돌려 원자료가 남는지로 확인합니다.
- 문서와 원자료는 `docs/benchmark/`에 둡니다. 이 문서, 원자료(`raw/`), 결과 문서(`RESULTS.md`)입니다.

## 도구 쓰기

측정 항목 하나를 재려면 저장소의 루트에서 아래를 실행합니다. ego lite가 열려 있고 `ego-browser`가 설치되어 있어야 합니다.

```sh
pnpm benchmark <항목> [--trials N]
```

- `<항목>`은 `tools/benchmark/items/`의 파일 이름입니다. 지금은 `overhead`(아래 "재는 코드의 비용"), `size`(위 "배포 크기"), `loading`(위 "로딩"), `render`(위 "렌더링"), `interaction`(위 "상호작용"), `dev`(위 "개발 경험")입니다.
- 명령은 두 확인 페이지를 `target/benchmark/`에 배포 빌드하고, 엔진마다 서버를 띄우고, ego lite에서 조건마다 두 엔진을 번갈아 `--trials`번(주지 않으면 20번) 잽니다. 끝나면 원자료의 경로를 찍습니다.
- 원자료의 이름은 `<항목>-<YYYY-MM-DD>.json`이고 날짜는 UTC입니다. 같은 날 다시 재면 앞의 파일을 두고 `-2`, `-3`을 붙인 새 파일을 씁니다.
- 원자료를 쓰기 전에 모든 페이지에서 창 크기, 픽셀 비율, 교차 출처 격리, 브라우저가 같은지, 조건마다 두 엔진의 canvas 크기가 같은지 확인합니다. 하나라도 어긋나면 쓰지 않고 멈춥니다.
- 원자료의 `tree`는 잰 커밋의 git 트리 해시입니다. rebase merge는 커밋의 해시를 바꾸지만 같은 내용의 트리 해시는 그대로이므로, main에서 같은 트리를 찾을 수 있습니다(#230).
- 커밋하지 않은 변경이 있으면 원자료의 `commit`과 `tree`에 `-dirty`가 붙습니다. 앞선 측정이 남긴 커밋하지 않은 원자료 파일은 셈에서 뺍니다. 남길 원자료는 커밋한 트리에서 잽니다.
- 전원은 `pmset`이 알려 준 이름(`AC Power` 따위)을 그대로 적습니다.

### 항목의 모양

브라우저 없이 빌드 결과만 재는 항목은 `conditions`, `env`(원자료에 꼭 있어야 할 환경 필드), `environment()`(그 항목이 더하는 환경), `measureBuilds(out)`를 내보냅니다. 도구는 `measureBuilds`에 빌드할 폴더를 주고, 돌려받은 runs를 원자료로 씁니다. 이 항목에 `--trials`를 주면 멈춥니다. `trials`는 1입니다. 크기는 같은 커밋에서 늘 같기 때문입니다.

페이지를 재는 항목은 `conditions`와 `measure(page)`를 내보내는 모듈입니다. 조건에는 `cache`(기본 켬), `network`(기본 늦추지 않음), `cpu`(기본 1), `warmups`(재기 전에 같은 페이지를 연 횟수, 기본 0), `params`(페이지의 URL에 더할 인수)를 둘 수 있습니다. 도구는 `measure(page, condition)`처럼 그 실행의 조건도 넘깁니다. 도구는 조건대로 브라우저를 맞추고 페이지를 열고 엔진이 canvas에 블록을 처음 그릴 때까지 기다린 뒤 `measure`를 부릅니다. `measure`는 ego-browser의 Page를 받아 `values`를 돌려줍니다. 재는 코드가 남긴 기록은 페이지의 `window.__benchmark`에 있습니다.

| `window.__benchmark`의 | 담는 것 |
|---|---|
| `contexts` | `getContext('webgl2')`를 부른 시각 |
| `draws` | 그리기 호출마다 `{ at, method, target, frame }`. `target`은 `canvas` 또는 `framebuffer`, `frame`은 그 호출이 든 `frames`의 번호(밖이면 `null`) |
| `frames` | `requestAnimationFrame` 콜백마다 `{ time, start, end }`. `time`은 브라우저가 콜백에 준 시각 |
| `inputs` | capture 단계의 입력 이벤트마다 `{ type, at }`. `at`은 `timeStamp` |
| `tips` | `#tip`에 `shown`이 붙은 시각 |
| `wasm` | wasm을 띄우는 호출마다 `{ method, start, end }` |
| `bare` | 감싸기 전의 함수. 재는 코드 자신의 비용을 잴 때 씀 |

- 브라우저의 버전은 ego lite가 CDP의 `Browser.getVersion`을 받지 않아 페이지의 `navigator.userAgentData`에서 읽습니다.

### 재는 코드의 비용

`overhead` 항목은 감싼 `drawArrays`와 감싸기 전의 `drawArrays`를 각각 20,000번 불러 걸린 시간을 남깁니다(`calls`, `bareMs`, `wrappedMs`). 그리기는 따로 만든 canvas에서 점 0개를 그리므로, 차이는 감싼 함수가 더한 일(`performance.now()`와 기록 하나)입니다. 잰 값은 원자료와 #229의 comment에 있습니다.

### 결과 문서 만들기

`RESULTS.md`의 표는 원자료에서 만듭니다. 표마다 `<!-- results:<표> <원자료>… -->`와 `<!-- /results -->` 사이에 있고, 아래 명령이 그 사이를 원자료로 다시 씁니다(#235).

```sh
pnpm benchmark:results
```

- `<표>`는 `tools/benchmark/results.mjs`의 `BLOCKS`에 있는 이름입니다. 원자료는 `docs/benchmark/raw/`의 파일 이름입니다.
- `pnpm test`는 `RESULTS.md`의 표가 원자료에서 다시 만든 것과 같은지 봅니다. 표를 손으로 고치면 실패합니다.
- 표 밖의 글은 손으로 씁니다. 글에 쓰는 숫자는 표의 값이나 그 값으로 한 산수이고, 표에 없는 숫자는 어디서 왔는지 함께 적습니다.

## 탐침

#6을 나눌 때와 이 이슈에서, 두 페이지를 `vite build`로 빌드해 압축 없는 로컬 서버로 띄우고 ego lite에서 한 번씩 보았습니다. 창은 1650 × 954, 픽셀 비율 2였습니다. 한 번씩 본 값이라 결과로 쓰지 않습니다. 위의 결정에 쓴 사실만 적습니다.

- 페이지의 `load`는 엔진이 준비된 때를 재지 못합니다. Rust 페이지는 `load`가 14ms였고 그때 wasm은 아직 띄우지 않았습니다.
- 두 엔진 모두 첫 그리기 호출이 `requestAnimationFrame` 밖, `getContext` 뒤 십몇 ms 안에 있었습니다. 페이지를 연 때부터 첫 그리기 호출 뒤 1초까지의 그리기 호출은 TypeScript 110번, Rust 16번이었습니다.
- 자동 회전 중 프레임 간격은 두 엔진 모두 p50 8.3ms였습니다.
- 자동 회전 중 `requestAnimationFrame` 콜백의 시간은 두 엔진 사이에 차이가 보였고, CPU를 6배 늦추면 두 쪽 모두 길어졌습니다. CDP의 CPU 늦추기가 ego lite에서 동작합니다.
- 단면을 고른 뒤 Event Timing은 아무것도 남기지 않았습니다.
- 쉬는 동안 두 엔진 모두 `requestAnimationFrame`을 부르지 않았습니다.
- `Page.addScriptToEvaluateOnNewDocument`로 넣은 스크립트가 두 페이지의 스크립트보다 먼저 돌았습니다.

## 지금 정하지 않은 것

- **메모리.** #232에서 재지 않기로 했습니다. 이 이슈는 그리는 비용을 재고, 메모리는 그 비용이 아닙니다. 두 엔진의 메모리는 놓인 곳이 달라(JS 힙과 wasm 선형 메모리) 하나만 재면 견줄 수 없습니다. 교차 출처 격리가 있으므로 페이지 전체를 재는 `performance.measureUserAgentSpecificMemory`를 쓸 수 있습니다. 필요하면 이슈를 따로 엽니다.
- **다른 브라우저와 기기.** 지금은 위의 기기와 ego lite 하나입니다. 다른 환경을 더하면 원자료를 따로 둡니다.
