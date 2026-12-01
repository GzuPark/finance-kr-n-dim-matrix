# TypeScript 엔진의 구조

이슈 [#45](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/45)의 결과물입니다. `engines/typescript` 안의 모듈, 의존 방향, 데이터가 흐르는 길, 도구를 정합니다.

패키지의 위치와 패키지 사이의 규칙은 [REPOSITORY.md](REPOSITORY.md)에 있습니다.

## 결정

| 항목 | 결정 |
|---|---|
| 모듈 | `query`, `view`, `renderer`, `engine` 네 개와 공개 진입점 `index.ts` |
| 의존 방향 | `engine` → `renderer` → `view` → `query`. 거꾸로 가져오지 않음 |
| Three.js | `renderer`만 사용 |
| 조회하는 방법 | `createMatrix`가 `Matrix`를 만들고, 부르는 쪽은 `Matrix`의 `cell`, `diff`, `grid`, `diffGrid`, `rule`, `source`, `taxonomy`로 묻기만 함. 저장하는 모양은 내보이지 않음 |
| 화면 없이 쓰기 | 조회와 단면의 값은 canvas 없이 쓸 수 있음. 그리기는 나중에 붙임 |
| 상태 | `engine`이 값 하나로 가짐. API로만 바꿈 |
| 테스트 실행기 | `node --test`. Node가 `.ts`를 직접 실행 |
| 타입 검사 | `tsc --noEmit`을 넷으로 나눠 실행. `query`와 `view`는 Node 타입도 DOM 타입도 없이, `src/` 전체는 DOM 타입으로, `test/`와 `check/`는 따로 검사. 테스트보다 먼저 실행 |
| 검사용 파서 | `oxc-parser`. 개발에만 사용 |
| 번들러 | Vite. 확인 페이지(`check/`)를 띄우는 데만 씀 |

## 모듈

```text
engines/typescript/
  src/
    index.ts     공개 진입점
    query/       조회
    view/        화면 모델
    renderer/    렌더러
    engine/      엔진
  check/         브라우저 확인 페이지. 개발할 때만 씀
  test/
    support/     테스트가 쓰는 검사 도구
```

네 모듈이 모두 있습니다. `renderer/`와 `engine/`은 [#51](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/51)에서 만들었습니다. `query/`는 [#46](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/46), [#47](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/47), [#48](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/48)에서, `view/`는 [#74](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/74)에서 만들었습니다. `src/`에는 `.ts` 파일만 둘 수 있고, 최상위에는 `index.ts`만 둘 수 있습니다.

| 모듈 | 맡는 일 | 가져올 수 있는 모듈 | 쓸 수 있는 패키지 |
|---|---|---|---|
| `query` | 받은 데이터를 합침. 칸 조회, 두 날짜 비교, 단면과 전체 조회 | 없음 | 없음 |
| `view` | 칸 조회의 결과를 칸의 값 하나와 각주로 줄임. 조회 결과와 엔진의 상태에서 어느 칸을 어디에 어떤 모양으로 그릴지 계산 | `query` | 없음 |
| `renderer` | 화면 모델을 Three.js로 그림. 카메라, 움직임, 화면 좌표에서 칸 찾기 | `view` | `three` |
| `engine` | 상태를 가지고 위 셋을 묶어 API와 이벤트를 내보임 | `query`, `view`, `renderer` | 없음 |
| `index.ts` | 밖에 내보일 것만 다시 내보냄 | 모두 | 없음 |

모듈마다 `index.ts`가 그 모듈의 문입니다. 다른 모듈과 공개 진입점은 모듈을 그 모듈의 `index.ts`로만 가져옵니다. 모듈 안의 파일끼리는 자유롭게 가져옵니다. 모듈의 `index.ts`는 밖에 보일 것만 다시 내보냅니다.

이 표의 원본은 `test/support/boundaries.ts`입니다. 모듈을 더하거나 규칙을 바꾸려면 그 파일을 고치고 이 표를 함께 맞춥니다.

### 이렇게 나눈 이유

- **`query`는 화면을 모릅니다.** 조회 규칙은 두 엔진이 맞춰야 하는 기준이고 `tests/contract/`로 확인합니다. Three.js나 DOM이 섞이면 화면 없이 테스트할 수 없습니다.
- **`view`를 `renderer`에서 떼었습니다.** 칸의 자리, 모양, 흐림, 강조는 계산입니다. 계산을 그리기와 나누면 계산은 화면 없이 테스트하고, 그리기는 받은 것을 옮기기만 합니다.
- **`renderer`는 `query`를 가져오지 않습니다.** 렌더러가 조회 결과를 직접 읽으면 상태를 해석하는 코드가 두 곳에 생깁니다. 렌더러가 알아야 하는 것은 모두 화면 모델에 담습니다. 그래서 렌더러에는 계좌 이름이나 축의 크기가 없습니다.
- **모듈은 `src/index.ts`를 가져오지 않습니다.** 공개 진입점을 안에서 쓰면 모듈 사이의 방향이 다시 얽힙니다.
- **다른 모듈은 `index.ts`로만 가져옵니다.** 모듈이 내보낸 것만 다른 모듈이 알게 되므로 안의 파일을 바꿔도 밖이 깨지지 않습니다.

## 데이터가 흐르는 길

```mermaid
flowchart LR
  input[받은 데이터] --> dataset[합친 데이터]
  dataset --> grid[조회 결과]
  state[엔진의 상태] --> grid
  grid --> model[화면 모델]
  state --> model
  model --> screen[화면]
  grid --> slice[단면의 값]
```

- 합친 데이터, 조회 결과, 단면의 값은 `query`가 만듭니다. 합친 데이터는 `query` 안에만 있고 `Matrix`가 감쌉니다.
- 화면 모델은 `view`가 만듭니다.
- 화면은 `renderer`가 그립니다.
- 상태를 바꾸고 다시 계산을 일으키는 것은 `engine`입니다.

단면의 값은 화면 모델을 거치지 않습니다. 예제의 HTML 표는 3D를 쓸 수 없는 환경에서도 나와야 하기 때문입니다.

## 엔진의 상태

`engine`이 상태를 값 하나로 가집니다. 상태는 직접 고치지 않고 API가 새 값으로 바꿉니다.

| 상태 | 뜻 |
|---|---|
| 조회일 | 큐브가 보이는 날짜. 만들 때 정하고 바꾸지 않음 |
| 넣은 계좌 | 큐브에 넣기로 고른 계좌 |
| 보기 | 전체, 단면 분리, 정면 가운데 하나. 단면 분리와 정면은 고정한 축과 위치를 가짐 |
| 선택 | 고른 칸의 좌표(`CellRef`). 없을 수 있음 |
| 자동 회전 | 큐브가 스스로 도는지 여부 |
| 정면 회전 고정 | 정면 보기에서 끌어도 돌지 않게 할지 여부 |

지금 엔진에 있는 상태는 조회일, 넣은 계좌, 보기, 선택, 자동 회전, 정면 회전 고정입니다.

선택은 고를 수 있는 칸만 가집니다. 흐려진 칸과 큐브에 없는 칸(넣지 않은 계좌의 칸 포함)은 고를 수 없어 `select`가 `QueryError`로 거절합니다. 넣은 계좌나 보기가 바뀌어 고른 칸을 더 고를 수 없게 되면(계좌를 뺐거나, 다른 단면으로 흐려졌거나, 보기에서 빠졌거나) 같은 알림 하나로 선택을 지웁니다. 고를 수 있는 채로 남으면 선택도 남습니다. 고르는 쪽이 3D의 누름이든 API든 길은 `select` 하나이고, 알림은 `subscribe`로 받습니다.

비교 기준일과 정부안 포함은 상태에서 뺐습니다. 조회일을 바꾸는 API도 없습니다. 셋은 이슈 [#53](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/53)에서 만들었다가 병합하지 않고 보류했습니다. 달라진 칸의 강조는 달라진 자리만 알리고 무엇이 어떻게 달라졌는지는 알리지 못했고, 전과 후의 값을 함께 보이려 하자 화면이 더 복잡해졌습니다. 조회 쪽의 두 날짜 비교(`diff`, `diffGrid`)와 화면 모델의 `include_pending`은 그대로 있습니다. 엔진에서 쓰는 길만 없습니다.

"보기"는 값 하나로 둡니다. 단면과 정면 여부를 따로 두면 "단면 없이 정면"처럼 있을 수 없는 조합이 생깁니다.

상태가 바뀔 때 다시 계산하는 범위는 아래와 같습니다.

| 바뀐 것 | 조회 결과 | 화면 모델 |
|---|---|---|
| 넣은 계좌 | 다시 계산 | 다시 계산 |
| 보기, 선택 | 그대로 | 다시 계산 |

렌더러는 새 화면 모델을 받으면 칸을 다시 놓고 앞의 모델과의 사이를 움직임으로 잇습니다. 모습이 달라진 칸만 골라 다시 그리는 일은 하지 않습니다. 날짜만 바뀌는 경우를 위한 것이었고 #53과 함께 보류했습니다.

## 밖으로 내보이는 API

여기서는 방향만 정합니다. 이름과 인자는 각 기능을 만드는 이슈에서 테스트와 함께 확정합니다. 써 보기 전에 전부 정하면 고치기 어려운 모양으로 굳기 때문입니다.

- **만들기.** 받은 데이터로 엔진을 만듭니다. canvas 없이 만들 수 있습니다.
- **그리기 붙이기.** canvas를 주면 3D를 그립니다. 3D를 쓸 수 없으면 실패를 알리고, 엔진의 나머지는 그대로 쓸 수 있습니다.
- **바꾸기.** 넣은 계좌, 보기, 선택을 바꿉니다.
- **읽기.** 지금 단면의 값과 지금 상태를 돌려줍니다.
- **알림.** 상태가 바뀌면 이벤트로 알립니다. 3D에서 칸을 누른 것도 선택이 바뀐 이벤트로 나갑니다.
- **없애기.** 그리기에 쓴 자원을 풉니다. 여러 번 불러도 결과가 같습니다.

오류를 알리는 방법은 두 가지로 나눕니다.

- 부르는 쪽이 고칠 수 있는 잘못은 그 자리에서 예외로 알립니다. 쓸 수 없는 데이터, 없는 계좌 ID, 없는 축이 여기에 듭니다. 데이터 오류의 표현은 아래 "데이터를 받는 방법"에서 정했습니다.
- 환경 때문에 생기는 실패는 값으로 돌려줍니다. 3D를 쓸 수 없는 경우가 여기에 듭니다. 예제가 표만 보이는 화면으로 넘어가야 하므로 예외로 흐름을 끊지 않습니다.

## 데이터를 받는 방법

이슈 [#46](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/46)에서 정했고, 이슈 [#47](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/47)에서 내보이는 모양을 바꿨습니다. 코드는 `src/query/dataset.ts`와 `src/query/matrix.ts`에 있습니다.

### 받는 모양

엔진은 파일을 읽지 않습니다. 부르는 쪽이 읽은 JSON을 `createMatrix`에 넘깁니다. 넘기는 값은 `JSON.parse`가 낸 값이어야 합니다.

```ts
createMatrix({ taxonomy, sources, rules: { 'isa.json': isa, 'fees.json': fees } })
```

- `taxonomy`와 `sources`는 파일 하나씩, `rules`는 규칙 파일마다 하나씩입니다.
- 입력의 타입은 `unknown`입니다. 파일을 스키마로 검사하는 일은 엔진의 몫이 아닙니다.
- `rules`는 객체여야 합니다. 객체가 아닌 값은 타입이 막으므로 엔진은 검사하지 않습니다.
- JSON이 만들 수 없는 값(`BigInt`, `Symbol`)은 다루지 않습니다.
- 복사는 JSON으로 쓰고 다시 읽어서 하므로 `-0`은 `0`이 됩니다.
- `rules`의 키는 부르는 쪽이 고른 이름이고 보통 파일 이름입니다. 엔진은 문제를 알릴 때 이 이름을 되돌려 줄 뿐 경로로 읽지 않습니다. 이름의 사전순으로 파일을 처리하므로 문제 목록은 넘기는 순서와 상관없이 같습니다.
- 한 번 부르면 `Matrix` 하나가 나옵니다. `Matrix`에 파일을 더하거나 두 `Matrix`를 합치는 함수는 없습니다. 고정된 데이터와 실제 데이터를 함께 쓰려면 두 번 부릅니다.

### 만들어지는 모양

`createMatrix`는 `Matrix`를 돌려줍니다. 부르는 쪽은 `Matrix`에 묻기만 하고 데이터가 어떻게 저장되는지는 모릅니다.

| 멤버 | 하는 일 |
|---|---|
| `taxonomy` | 계좌, 상품, 항목, 세목을 분류 파일에 적힌 순서로 돌려줌. 축의 순서입니다. 읽을 때마다 새로 복사합니다 |
| `cell(query)` | 칸 조회 |
| `ruled(query)` | 그 칸에 조회한 항목 자신의 규칙이 있는지. 거래 불가에 가린 규칙도 셉니다 |
| `diff(query)` | 한 칸을 두 날짜에 견주어 달라진 건을 알림 |
| `grid(query)` | 전체 또는 한 축을 고정한 단면의 칸을 조회 |
| `diffGrid(query)` | 전체 또는 단면의 모든 칸을 두 날짜에 견줌 |
| `rule(id)` | 건의 `rule_id`가 가리키는, 기록된 규칙 전체 |
| `source(id)` | 규칙이 가리키는 출처 |

- 받은 파일을 복사해 가집니다. 부른 뒤에 입력을 바꿔도 `Matrix`가 바뀌지 않고, 같은 입력으로 만든 두 `Matrix`는 아무것도 공유하지 않습니다.
- `Matrix`가 내주는 값(`taxonomy`, 조회 결과의 건, `rule`, `source`)도 복사본입니다. 받은 값을 바꿔도 `Matrix`와 다음 답이 바뀌지 않습니다. `taxonomy`는 읽을 때마다 새로 복사하므로 한 번 읽어 두고 씁니다.
- 읽기만 한다는 약속은 컴파일할 때만 지켜집니다. 엔진은 아무것도 얼리지 않습니다. 복사본이므로 타입을 단언해 바꿔도 `Matrix`에는 닿지 않습니다.
- 안에서는 `Dataset`(`ReadonlyMap` 여섯 개)에 담지만 내보내지 않습니다. 안의 모양과 순회 순서는 부르는 쪽에 드러나지 않으므로 바꿀 수 있습니다.
- 칸 조회 결과의 순서는 `compareForListing` 한 곳이 정합니다(규칙 ID가 마지막 기준입니다). `createDataset`은 규칙 항목을 ID순으로 놓지만, 이는 `DataError`의 문제 목록이 입력 순서와 상관없이 같게 하려는 것일 뿐 조회 결과의 순서와는 관계가 없습니다. 그래서 규칙 파일을 넘기는 순서가 달라도 `taxonomy`, 모든 규칙과 출처, 칸 조회의 결과가 같습니다.

### 쓸 수 없는 데이터

데이터를 합칠 수 없거나 순서를 정할 수 없을 때만 `DataError` 하나를 던집니다. `problems`에 찾은 문제를 모두 담고, 비어 있는 일은 없습니다. 문제마다 어느 입력에서 나왔는지(`taxonomy`, `sources`, 규칙 파일의 이름)를 적습니다.

| `code` | 경우 |
|---|---|
| `unsupported_version` | 파일의 `schema_version`이 1이 아님 |
| `malformed_file` | 파일이 객체가 아님. 합칠 때 읽는 목록이 없거나 배열이 아님. 목록의 항목이 객체가 아니거나 문자열 `id`가 없음. 항목이면 `key`와 `index`를 적고 목록마다 처음 하나만 알림 |
| `duplicate_id` | 한 종류의 ID가 겹침. 규칙은 파일을 가로질러 봄. 그 ID를 가진 입력을 모두 적음 |
| `unknown_component` | 규칙이 분류에 없는 세목을 씀 |

네 경우만 정한 이유는 아래와 같습니다.

- 버전이 다르면 필드의 뜻을 모르므로 읽을 수 없습니다. 목록이 없으면 합칠 수 없습니다.
- 항목이 객체가 아니거나 `id`가 없으면 색인에 넣을 수 없습니다. `id`가 문자열이 아니면 규칙의 순서가 파일을 넘기는 순서에 따라 달라집니다. `id` 말고 항목의 다른 필드는 보지 않습니다.
- 겹치는 ID는 어느 쪽을 쓸지 추측해야 합니다.
- 없는 세목은 조회 결과의 순서를 정할 수 없습니다.
- 나머지는 스키마와 `tools/check-dataset.mjs`가 이미 검사합니다. 엔진이 되풀이하면 두 곳의 규칙이 어긋납니다. 조회 규칙의 전제([QUERY.md](../data/QUERY.md))도 이 검사를 통과한 데이터를 받는다는 것입니다.

검사를 통과하지 못한 파일은 그 뒤의 합치기에 아무것도 내지 않습니다. 그래서 한 파일의 문제 때문에 엉뚱한 두 번째 문제가 따라 생기지 않습니다. 입력이 파싱된 JSON이고 `rules`가 객체이면 `createMatrix`는 `DataError` 말고는 던지지 않습니다. 버전이 1이 아닌 파일은 목록을 보지 않고 `unsupported_version`만 알립니다. 문제 목록은 `rules`의 키 순서와 상관없이 같습니다.

### 데이터가 보장하는 것

`createMatrix`가 돌아오면 아래가 참입니다.

- 한 종류 안에서 ID가 겹치지 않습니다.
- 모든 규칙의 `component`는 분류에 있습니다.
- 모든 입력 파일의 `schema_version`이 1입니다.

보장하지 않는 것도 있습니다. 규칙의 계좌, 상품, 항목, 출처 참조가 실제로 있는지는 확인하지 않습니다. 이는 `tools/check-dataset.mjs`의 몫입니다.

### 검토한 대안

- **`Dataset`을 일반 데이터로 내놓기.** #46에서 택했고 #47에서 바꿨습니다. 일반 데이터는 테스트에서 바로 비교할 수 있고 순회 순서도 `Map`으로 바로 드러나기 때문입니다. 부르는 쪽이 엔진의 안쪽을 몰라도 원하는 것을 물을 수 있어야 한다는 요구가 더해지면서 이유가 뒤집혔습니다. 여섯 개의 `Map`과 그 순회 순서를 내보이면 부르는 쪽이 `rules`를 직접 훑어 선택 규칙을 다시 구현할 수 있고, 안의 모양을 바꿀 수 없습니다. #46이 걱정한 "읽는 방법이 생길 때마다 함수가 늘어난다"는 점은, `Matrix`의 멤버가 저장소를 읽는 함수가 아니라 부르는 쪽의 질문(`cell`, `diff`, `rule`, 뒤따를 `slice`)이라서 줄어듭니다. 테스트는 안을 비교하지 않고 답을 비교합니다.
- **입력에 타입 붙이기.** 호출하는 쪽이 `JSON.parse` 결과를 타입으로 단언하게 됩니다. 검사하지 않은 값에 타입을 붙이는 셈이라 `unknown`으로 받았습니다.
- **첫 문제만 알리기.** 데이터를 한 번 고칠 때마다 다시 돌려야 합니다. 모든 문제를 한 번에 알립니다.
- **규칙 파일을 배열로 받기.** 문제를 알릴 때 어느 파일인지 말할 이름이 없습니다. 이름을 키로 하는 객체로 받습니다.
- **항목별 색인을 지금 만들기.** 실제 데이터는 규칙 144개이고 전체 격자를 훑어도 계산이 작습니다. 재 보기 전에는 만들지 않습니다.

## 조회 API

이슈 [#47](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/47)에서 정했습니다. 코드는 `src/query/`에 있습니다.

### 묻는 방법

```ts
const matrix = createMatrix(input);
const result = matrix.cell({ date: '2026-01-01', account: 'general', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' });
if (result.status === 'resolved') for (const entry of result.entries) matrix.rule(entry.rule_id);
```

- `cell`의 키는 [QUERY.md](../data/QUERY.md)와 `tests/contract/cases.json`의 `query`(`type` 제외)와 같습니다. 이름을 바꿔 옮기는 코드가 없습니다. `include_pending`과 `include_unverified`의 기본은 `false`입니다.
- 결과는 `status`로 나뉘는 합 타입입니다. `resolved`는 건이 하나 이상이고, `unknown`은 비어 있고, `ineligible`은 비어 있으면서 `eligibility_rule`을 가집니다. 건에 없는 키는 없는 채로 두며 `undefined`로 채우지 않습니다.
- 건에 없는 정보(출처, 법적 상태, 날짜 기준)는 `matrix.rule(entry.rule_id)`로 읽습니다.
- `ruled`는 `cell`과 같은 인자를 받고 같은 `QueryError`를 던집니다. `cell`이 규칙을 고르는 단계(대상, 기간, `include_pending`, `include_unverified`)를 그대로 거쳐 조회한 항목의 규칙이 하나라도 남으면 `true`입니다. `cell`과 달리 `eligibility`의 불가를 먼저 보지 않습니다. 그래서 `cell`이 `ineligible`로 답하는 칸에서도 그 항목 자신의 규칙이 있는지 알 수 있습니다. `cell`, `diff`, `grid`, `diffGrid`의 결과는 바뀌지 않습니다. `ruled`는 계약 사례에 없는 TypeScript 엔진의 질문이고, 화면이 항목을 남길지 정할 때 씁니다(아래 "큐브 API").
- 정부안은 법적 상태가 `proposed`나 `passed`인 규칙입니다. 걸러내는 단계와 나열 순서가 같은 판정을 씁니다.
- `state`, `legal_status`, `review_status`, `situation`, 비율의 `base`의 허용 값은 `src/query/rule.ts`의 목록에서 타입을 만들고, `test/vocabulary.test.ts`가 그 목록이 `schemas/rules.schema.json`과 같은지 검사합니다.

### 잘못된 인자

부르는 쪽이 고칠 수 있는 인자의 잘못은 `QueryError`로 던집니다. `DataError`와 다른 클래스이고, 쓸 수 없는 데이터는 `QueryError`가 되지 않습니다. `problems`에 찾은 문제를 모두 담고 비어 있는 일은 없습니다.

| `code` | 경우 |
|---|---|
| `invalid_date` | `date`, `from`, `to`가 실제 달력에 있는 `YYYY-MM-DD`가 아님. 윤년을 따짐. `key`가 어느 날짜인지 알림. #48 전에는 `key`가 없었습니다. `diff`와 모양을 맞추려고 `cell`의 날짜 오류에도 `key: 'date'`가 생겼고, `message`가 `date`를 앞에 적게 바뀌었습니다 |
| `unknown_id` | 없는 ID. `kind`가 `account`, `product`, `metric`, `rule`, `source` 가운데 하나이고 `id`를 적음 |
| `product_not_allowed` | 계좌 단위 항목에 `product`를 줌 |
| `product_required` | 조합 단위 항목에 `product`를 주지 않음 |
| `not_in_cube` | 큐브에 없는 단면. `axis`와 `id`를 적음. 분류에 없는 ID도 포함 |
| `not_selectable` | 고를 수 없는 칸. `account`, 있으면 `product`, `metric`을 적음 |
| `invalid_argument` | 값의 타입이 틀림. `key`와 `expected`를 적음. `date`(`diff`는 `from`과 `to`), `account`, `metric`은 문자열, `product`는 있으면 문자열, `include_pending`과 `include_unverified`는 있으면 불리언. `view`는 없거나 `{ mode: 'full' }`이거나 축과 문자열 `id`를 가진 단면, 정면. 원시 타입이 아닌 `expected`는 선언의 타입 이름(`GridSlice`, `CubeView`, `CellRef`, `SelectableSituation`, `Axis`, `TableCell[]`)입니다 |

- 항목이 없으면 상품이 항목에 맞는지는 따지지 않습니다. 그래도 상품이 분류에 없으면 그것도 함께 알립니다. 항목의 타입이 틀리면 위 규칙대로 상품의 문제는 나오지 않습니다. 계좌 단위 항목에 상품을 주면 그 상품이 있는지는 보지 않고 `product_not_allowed`만 알립니다.
- 타입이 틀린 키는 그 키의 나머지 검사를 건너뜁니다. 문자열이 아닌 `date`는 `invalid_date`가 아니라 `invalid_argument`만 알립니다. 타입이 틀린 `include_pending`을 참으로 보지 않습니다.
- 타입이 틀린 키가 하나라도 있으면 `QueryError`는 `invalid_argument` 문제만 담습니다. 없는 ID, 날짜, 큐브에 없는 단면 같은 뜻의 문제는 모양이 맞을 때만 나옵니다. 이 거르기는 `QueryError`의 생성자 한 곳이 하므로 `cell`, `diff`, `grid` 같은 조회에도, 화면 쪽의 `display`, `displayTable`, `slice`, `cube`에도 같습니다. 예를 들어 `grid({ date, accounts: ['nope'], include_pending: 'x' })`는 `include_pending`의 문제 하나만 알립니다. #121에서 Rust 엔진과 같은 규칙으로 맞췄고, 그 전에는 뜻의 문제도 함께 담았습니다. 거르기를 화면 쪽에만 두면 `grid`에서 두 엔진이 다시 달라지므로 조회에도 둡니다. QUERY.md는 오류의 모양을 엔진이 정하게 하고 계약 사례에 두지 않습니다.
- 문제는 `date`, `account`, `metric`, `product`, `include_pending`, `include_unverified`의 순서로 담습니다. `diff`는 `date` 자리에 `from`, `to`가 차례로 옵니다. 부르는 쪽이 보는 순서이므로 테스트가 고정합니다.
- `cell`이 `QueryError`만 던진다고 말할 수 있는 조건은 둘입니다. 데이터가 스키마와 `tools/check-dataset.mjs`의 검사를 통과했고, 질의가 객체입니다. 객체가 아닌 값(`null`, 문자열)은 계약 밖이고 무엇이 던져지는지 정하지 않습니다.
- 잘못된 질문에 `unknown`을 돌려주지 않습니다. `unknown`은 아직 수집하지 않았다는 뜻입니다([QUERY.md](../data/QUERY.md)).

### 두 날짜 비교

```ts
const changes = matrix.diff({ from: '2025-12-31', to: '2026-01-01', account: 'general', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' });
```

- `diff`의 키는 [QUERY.md](../data/QUERY.md)와 `tests/contract/cases.json`의 `query`(`type` 제외)와 같습니다. `date` 대신 `from`과 `to`를 받습니다.
- 결과는 `{ from_status, to_status, changes }`입니다. `changes`의 한 건은 `kind`로 나뉘는 합 타입이라 어느 쪽이 있는지를 타입이 말합니다. `added`는 `to`만, `removed`는 `from`만, `state_changed`와 `value_changed`는 둘 다 가집니다. 한쪽은 `rule_id`와 `state`, `value`입니다. `component`와 `conditions`는 짝에 없으면 없는 채로 둡니다.
- 받은 결과는 복사본입니다. 바꿔도 `Matrix`와 다음 답이 바뀌지 않습니다.
- `from`이 `to`보다 늦거나 같아도 던지지 않고 답합니다.
- 인자의 잘못은 `cell`과 같은 `QueryError`로 알립니다. `from`과 `to`는 `date`와 같이 검사합니다.
- 코드는 `src/query/diff.ts`에 있습니다. 두 날짜에 `resolveCell`을 한 번씩 부른 뒤 규칙을 짝짓습니다. 규칙 선택, 정부안 판정, 나열 순서는 다시 구현하지 않고 `cell.ts`의 것을 씁니다. 짝은 세목, 조건, 정부안 여부로 짓고, 값은 내용으로 비교하므로 객체의 키 순서는 보지 않습니다. 비율의 글자는 비교하기 전에 바꾸지 않습니다. 같은 세율은 늘 같은 글자로 적도록 스키마가 막기 때문입니다([RECORDING.md](../data/RECORDING.md)).

### 전체와 단면 조회

이슈 [#49](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/49)에서 정했습니다.

```ts
matrix.grid({ date: '2026-01-01' });
matrix.grid({ date: '2026-01-01', accounts: ['general'], slice: { axis: 'product', id: 'kr_stock_kospi' } });
matrix.diffGrid({ from: '2025-12-31', to: '2026-01-01', slice: { axis: 'metric', id: 'sell_transaction_tax' } });
```

`grid`는 `GridQuery`, `diffGrid`는 `DiffGridQuery`를 받습니다. 두 타입과 `GridSlice`, `GridResult`는 공개 진입점에서 내보냅니다.

| 키 | 뜻 |
|---|---|
| `date` | `grid`의 조회일. `cell`과 같은 날짜 검사 |
| `from`, `to` | `diffGrid`의 두 조회일. 역순과 같은 날짜도 허용 |
| `accounts` | 선택할 계좌 ID 목록. 없으면 아래 기본 선택을 사용 |
| `slice` | `{ axis: 'account' 또는 'product' 또는 'metric', id: string }`. 없으면 전체 조회 |
| `include_pending`, `include_unverified` | 각 칸의 규칙 포함 여부. 둘 다 기본은 `false` |

계좌의 기본 선택은 `grid`에서는 조회일에, `diffGrid`에서는 두 날짜 중 어느 한쪽에 기간이 맞는 규칙을 가진 계좌입니다. `proposed`와 `passed`인 규칙은 기본 계좌 선택에 쓰지 않습니다. 기간은 `cell`과 같이 시작일을 포함하고 종료일을 포함하지 않습니다. `include_pending`과 `include_unverified`는 칸의 내용만 바꾸며 기본 계좌 선택에는 영향을 주지 않습니다. 미검증 규칙만 있는 계좌도 기본 선택에 들어갈 수 있습니다.

`accounts`를 주면 기본 선택을 대신합니다. 정부안만 있거나 해당 날짜에 규칙이 없는 계좌도 넣을 수 있습니다. 중복은 없애고 분류 파일의 계좌 순서로 나열합니다. `[]`는 계좌를 하나도 고르지 않습니다. 두 날짜 사이에 같은 좌표를 유지하려면 `accounts`를 명시합니다.

결과는 `grid`가 `GridResult<CellResult>`, `diffGrid`가 `GridResult<DiffResult>`입니다.

| 키 | 모양과 순서 |
|---|---|
| `accounts` | 선택된 계좌 ID 목록. 분류 파일의 계좌 순서 |
| `combination` | `{ account, product, metric, result }` 목록. 계좌, 상품, 항목의 분류 순서 |
| `account` | `{ account, metric, result }` 목록. 계좌, 항목의 분류 순서. `product` 키는 없음 |

`combination`은 조합 단위 항목만, `account`는 계좌 단위 항목만 담습니다. 규칙이 없는 항목과 `unknown`, `ineligible`인 칸도 좌표를 유지합니다. 각 `result`는 같은 인자로 `cell` 또는 `diff`를 직접 부른 결과와 같습니다. 계좌 ID 목록과 칸의 중첩 값까지 모두 복사본입니다.

단면은 선택된 계좌와 고정한 축의 교집합입니다.

| 고정한 축 | 남는 좌표 |
|---|---|
| `account` | 선택된 계좌에 그 ID가 있으면 해당 계좌의 두 목록. 없으면 계좌 목록과 두 칸 목록 모두 비어 있음 |
| `product` | 해당 상품의 `combination`만 남음. `account`는 비어 있음 |
| `metric` | 조합 단위 항목이면 `combination`만, 계좌 단위 항목이면 `account`만 남음 |

인자는 좌표를 나열하기 전에 한 번 검사합니다. 빈 계좌 목록에서도 날짜, 불리언, 계좌 ID, 단면을 검사합니다. 없는 계좌나 단면 ID는 `unknown_id`이고, `kind`는 해당 축입니다. `accounts`가 문자열 배열이 아니면 `invalid_argument`, `key: 'accounts'`, `expected: 'string[]'`입니다. 배열의 빈 자리도 잘못입니다. `slice`의 축이나 ID 타입이 틀리면 `invalid_argument`, `key: 'slice'`, `expected: 'GridSlice'`입니다. 문제 순서는 날짜, `include_pending`, `include_unverified`, `slice`, `accounts`입니다. `diffGrid`는 날짜 자리에 `from`, `to`를 차례로 검사합니다. 객체가 아닌 최상위 질의는 `cell`처럼 계약 밖입니다.

코드는 `src/query/grid.ts`에 있습니다. 두 메서드는 좌표 나열을 함께 쓰고, 규칙의 선택과 비교는 기존 칸 조회 함수에 맡깁니다. 기본 비교 계좌를 두 날짜의 합집합으로 골라 사라진 계좌와 새 계좌의 변화를 함께 돌려줍니다. 계좌 단위 항목은 상품 없이 나열하므로 상품 수만큼 같은 결과를 반복하지 않습니다. 표의 방향과 그리기는 부르는 쪽이 정합니다.

### 모양을 정한 이유

- **파일마다 아는 것이 하나입니다.** `arguments.ts`는 부르는 쪽이 적을 수 있는 것, `cell.ts`는 QUERY.md의 칸 조회, `rule.ts`는 어휘, `grid.ts`는 전체와 단면의 좌표 나열, `dataset.ts`는 파일 합치기, `matrix.ts`는 이들을 잇는 일을 맡습니다. QUERY.md의 칸 조회가 바뀌면 `cell.ts`를, 두 날짜 비교가 바뀌면 `diff.ts`를 고칩니다. 비교는 칸 조회를 바꾸지 않고 `cell.ts`의 함수를 그대로 씁니다.
- **인자는 검사한 뒤에야 선택으로 넘어갑니다.** `parseCellQuery`가 `CellQuery`를 `ValidCell`로 바꿉니다. `ValidCell`에서는 항목의 단위와 상품의 있고 없음이 타입으로 맞아 있어서 `cell.ts`에는 "계좌 단위 항목에 상품이 있는 경우"를 다루는 갈래가 없습니다. 날짜는 `Day`라는 이름표를 단 문자열이고 `arguments.ts`의 조회 검사 함수들만 만듭니다. 그래서 저장된 날짜와 문자열로 비교해도 맞습니다.
- **넣어 주는 것은 값입니다.** `resolveCell(cell, { rules, componentOrder })`는 저장소를 모르고 규칙 목록과 세목 순서만 받습니다. `parseCellQuery`는 `Dataset` 전체가 아니라 읽는 조회 셋만 받습니다. 둘 다 손으로 만든 값으로 테스트하고, 뒤따르는 이슈가 더 좁은 규칙 목록을 넘겨도 `cell.ts`를 고치지 않습니다. `Matrix`를 받는 곳(뒤따를 `engine`)은 테스트에서 가짜 `Matrix`를 넣을 수 있습니다. `Matrix`가 객체 타입이기 때문입니다.
- **뒤따르는 이슈가 붙는 방법.** 두 날짜 비교(#48), 전체와 단면 조회(#49)는 `Matrix`의 멤버입니다. `grid`는 `resolveCell`과 `toCellResult`를, `diffGrid`는 `diffCell`을 다시 씁니다. 칸 조회는 고치지 않습니다. 나열 순서와 정부안 판정이 `query` 안에만 있으므로, 부르는 쪽이 두 규칙을 다시 구현할 일이 없어야 합니다. 새 멤버가 그 일을 맡습니다.
- **일부러 추상화하지 않은 것.**
  - 선택 단계(대상, 기간, 법적 상태, 검토 상태)를 끼워 넣는 전략은 두지 않습니다. 단계는 두 엔진이 맞춰야 하는 규칙이고, 끼워 넣을 수 있으면 `cases.json`이 정하지 않은 조회를 만들 수 있습니다. 구현도 하나뿐입니다.
  - 규칙을 훑는 일 앞에 인터페이스를 두지 않습니다. 구현이 하나이고, 색인은 재 보기 전에는 만들지 않기로 했습니다. 필요해지면 `resolveCell`에 넘기는 값이 바뀔 뿐입니다.
  - 시계를 넣지 않습니다. 모든 조회가 날짜를 받습니다.

## 값 하나 API

이슈 [#74](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/74)에서 정했습니다. 계산 규칙은 [CELL_VALUE.md](../view/CELL_VALUE.md)에 있고 이 절은 엔진의 모양만 적습니다. 코드는 `src/view/`에 있습니다.

```ts
const view = createView(matrix);
view.display({ date: '2026-01-01', account: 'general', product: 'kr_stock_kospi', metric: 'sell_transaction_tax', situation: 'pension_over_threshold_separate' });
view.displayTable({ date: '2026-01-01', cells: [{ account: 'general', product: 'kr_stock_kospi', metric: 'sell_transaction_tax' }] });
```

- `createView(source)`는 `View`를 돌려줍니다. `source`는 `Matrix`의 `cell`, `grid`, `rule`, `ruled`, `taxonomy`만 있으면 됩니다. `grid`와 `ruled`는 큐브와 단면이 씁니다. `Matrix`가 그대로 들어가고, 테스트는 같은 모양의 가짜 객체를 넣을 수 있습니다. `view`가 `source`를 부르는 곳은 `view.ts` 한 파일입니다.
- `display(query)`는 칸 하나의 `CellDisplay`를, `displayTable(query)`는 칸의 목록을 읽는 순서로 받아 각주 번호를 매긴 `DisplayTable`을 돌려줍니다. 계약 사례의 `display`와 `display_table`이 두 함수에 대응합니다.
- `display`의 입력은 칸 조회의 입력에 `situation`을 더한 것입니다. `displayTable`은 `date`, `situation`, `include_pending`, `include_unverified`를 칸들이 함께 쓰고, 칸마다 `account`, `product`, `metric`을 받습니다.
- `View.situations`는 화면에서 고를 수 있는 상황의 목록입니다. 읽을 때마다 새로 복사합니다.
- 결과에서 없는 키는 없는 채로 둡니다. `blank`는 타입이 `footnotes`, `pending`, `marks`를 가질 수 없게 막습니다.
- 답은 부를 때마다 새 객체입니다. 받은 쪽이 고쳐도 다음 답에 영향이 없습니다. `displayTable`은 칸 하나라도 잘못이면 잘못된 첫 칸의 문제만 `QueryError`에 담습니다.
- `createView`는 분류를 한 번 읽어 세목의 이름을 두고, 칸을 물을 때마다 건의 규칙을 읽어 `situation`과 `legal_status`를 얻습니다.

고를 수 없는 `situation`은 `QueryError`로 알립니다. 코드는 `invalid_argument`, `key`는 `situation`, `expected`는 `SelectableSituation`입니다. 값이 없거나 `undefined`이면 기본 가정이고, 그 밖의 값은 모두 잘못입니다. 데이터에는 있어도 고를 수 없는 `non_annuity_withdrawal`, 문자열이 아닌 값도 같습니다. 타입이 틀린 키이므로 칸의 뜻의 문제(없는 ID 따위)를 가립니다. `displayTable`은 어느 칸도 조회하기 전에 키의 타입을 `date`, `cells`, `include_pending`, `include_unverified`, `situation`의 차례로 모두 봅니다. `cells`가 목록이 아니면 `invalid_argument`(`key: 'cells'`, `expected: 'TableCell[]'`)이고, 목록이면 모양이 틀린 첫 칸을 그 칸의 `account`, `metric`, `product`로 알립니다. 객체가 아닌 칸은 `account`와 `metric`이 없는 칸입니다. 칸이 없어도 이 검사는 합니다. 타입이 모두 맞으면 칸을 차례로 조회하고 잘못된 첫 칸의 문제를 알립니다. Rust 엔진과 같은 차례입니다(#121).

### 단면의 값

`view.slice({ date, accounts, include_pending, axis, id, situation })`는 단면 하나의 값을 예제의 HTML 표에 맞는 모양으로 돌려줍니다. 화면 모델을 거치지 않으므로 3D를 쓸 수 없어도 나옵니다. 코드는 `src/view/slice-table.ts`입니다.

- `Slice`는 `axis`, `id`, 표 둘, `footnotes`입니다. 조합 항목의 칸은 `combination`, 계좌 단위 항목의 칸은 `account`에 담고, 칸이 없는 표는 키가 없습니다. 표(`SliceTable`)는 `rowAxis`, `columnAxis`, `rows`, `columns`(`{ id, name }`)와 `cells[r][c]`입니다. 칸은 `displayTable`의 칸(`DisplayTableCell`)입니다.
- 계좌 단면은 상품 × 조합 항목의 `combination`과 계좌 한 줄 × 계좌 단위 항목의 `account`, 상품 단면은 조합 항목 × 계좌의 `combination`, 조합 항목의 단면은 상품 × 계좌의 `combination`, 계좌 단위 항목의 단면은 그 항목 한 줄 × 계좌의 `account`입니다. 정면 보기가 계좌를 가로로 놓으므로 계좌가 있는 표는 계좌가 열이고, 표를 주어진 대로 그리면 정면에서 본 큐브와 칸마다 같은 자리에 같은 값이 나옵니다.
- 항목은 큐브와 같은 것이 빠집니다. 빠지는 항목은 아래 "화면 모델"이 정하고, 단면 하나만 보고 정하지 않고 격자 전체로 정합니다.
- 칸의 값은 `view.displayTable`과 같습니다. 같은 `reduceCell`과 `numberFootnotes`를 쓰고 값을 다시 계산하지 않습니다. 각주 번호는 두 표를 하나로 이어 조합 표가 먼저이고 각 표는 행 순서대로 매깁니다. 정면 보기의 `label`도 같은 순서(`readingOrder`)로 매기므로 큐브의 칸과 표의 같은 칸은 같은 번호를 가집니다.
- 오류도 큐브와 같습니다. 분류에 없거나 큐브에 없는 `id`는 `not_in_cube`, 축이 셋 가운데 하나가 아니면 `invalid_argument`(`key: 'axis'`, `expected: 'Axis'`), `id`가 문자열이 아니면 `invalid_argument`(`key: 'id'`), 고를 수 없는 `situation`은 `display`처럼 마지막에 붙는 `invalid_argument`입니다. 타입이 틀린 키가 있으면 그 문제만 담기므로, 여럿이 함께 틀리면 축, `id`, `situation`의 문제가 이 차례로 담깁니다. 단면에 표가 하나도 없는 경우(넣은 계좌가 없는 상품 단면 따위)도 `not_in_cube`입니다.

`src/index.ts`는 `export *`를 쓰지 않고 내보낼 것을 하나씩 적습니다. 값은 `createMatrix`, `createView`, `createEngine`, `DataError`, `QueryError` 다섯뿐입니다. 정부안 판정처럼 모듈이 다른 모듈에 내주는 것은 공개되지 않습니다.

### 모양을 정한 이유

- **파일마다 아는 것이 하나입니다.** `view.ts`는 `source`를 부르고 질문을 검사하는 어댑터, `reduce.ts`는 CELL_VALUE.md의 계산 순서, `text.ts`는 글자, `decimal.ts`는 정확한 소수 계산, `table.ts`는 각주 번호, `vocabulary.ts`는 기준과 세목과 고정된 글자의 목록, `model.ts`는 주고받는 값의 모양입니다.
- **계산은 평범한 값만 봅니다.** `reduce.ts`와 `table.ts`는 `Matrix`를 모르고 건의 목록만 받습니다. 규칙을 읽는 일이 바뀌어도 계산은 그대로입니다. 테스트는 이 파일들을 직접 가져오지 않고 `createView`를 거칩니다. 계산 규칙은 계약 사례가, 읽는 일은 가짜 `ViewSource`를 넣은 테스트가 확인합니다.
- **기준은 목록에서 정합니다.** 비율의 `base`마다 역할(더함, 얹힘, 다른 세액)과 기준의 말을 `vocabulary.ts`의 표에 적습니다. 표의 타입이 `base`의 모든 값을 요구하므로 스키마에 기준을 더하면 역할과 말이 없는 한 컴파일되지 않습니다.
- **정부안의 판정은 `query`에 둡니다.** `view`는 `query`가 내주는 판정을 그대로 씁니다. 같은 판정이 두 곳에 생기지 않습니다.
- **소수는 `bigint`로 계산합니다.** 부동소수가 `2.0005%`를 `2%`로 적는 사례가 계약 사례에 있습니다.

## 큐브 API

이슈 [#51](https://github.com/GzuPark/finance-kr-n-dim-matrix/issues/51)에서 정했습니다. 무엇을 어떤 모양으로 보이는지는 [DISPLAY.md](../view/DISPLAY.md)의 "3D 큐브"가 정하고, 이 절은 엔진의 모양만 적습니다.

```ts
const engine = createEngine(matrix, { date: '2026-01-01' });
const attached = engine.attach(canvas, { theme: 'light', background: 'filled' });
if (!attached.ok) showTableOnly(attached.reason);
engine.setAccounts(['general', 'irp']);
engine.setAutoRotate(true);
engine.resetCamera();
engine.dispose();
```

### 화면 모델

`view.cube({ date, accounts, include_pending })`가 `CubeModel`을 돌려줍니다. 코드는 `src/view/cube.ts`와 `src/view/model.ts`에 있습니다.

- `cube`는 `grid`를 한 번 부르고, 칸마다 값 하나 계산(`reduceCell`)을 기본 상황으로 거쳐 모양과 색을 정합니다. 배치는 `layoutCube`가 평범한 값만 받아 계산합니다.
- `view.cube`는 `view`(`CubeView`)를 받아 큐브의 어느 부분을 보는지 정합니다. 없으면 전체입니다. `CubeView`는 `{ mode: 'full' }` 또는 `{ mode: 'slice' | 'front', axis, id }` 하나의 값이므로 "단면 없는 정면"은 쓸 수 없습니다. 모양이 틀리면 `invalid_argument`(`key`가 `view`, `expected`가 `CubeView`)로 알립니다. 격자의 인자도 틀리면 오류는 하나이고, 타입이 틀린 격자의 인자가 정해진 차례대로 먼저, `view`의 문제가 마지막에 옵니다. 날짜 같은 뜻의 문제는 `view`의 모양이 틀리면 나오지 않습니다. 모델은 받은 `view`를 그대로 담고, 칸마다 `dimmed`를 가집니다. 전체 보기에서는 모두 `false`입니다. 단면과 정면은 같은 자리에 칸을 놓습니다. 단면의 칸은 `dimmed: false`로 큐브의 가장 바깥 줄에서 두 칸 밖으로 나가고, 나머지는 제자리에서 `dimmed: true`입니다. 정면에서는 축이 `[]`이고 `frame`이 없습니다. 계좌 단위 항목의 칸(`product`가 없는 칸)은 전체 보기에 없습니다. 계좌 단면은 그 계좌의 칸만, 계좌 단위 항목의 단면은 그 항목의 줄(계좌마다 한 칸)만, 상품 단면과 조합 항목의 단면은 하나도 모델에 담지 않습니다. 담긴 칸은 단면의 칸과 함께 판의 높이에서 빠집니다(계산은 `src/view/slice.ts`의 `withSlice`). 빠지는 방향과 거리의 이유는 DISPLAY.md의 "단면 분리"에 있고, 계산은 `src/view/slice.ts`의 표 하나가 축마다 정합니다. 분류에 없는 `id`, 큐브에 넣지 않은 계좌, 큐브에서 빠진 항목처럼 단면에 칸이 하나도 없으면 `not_in_cube`(`axis`, `id`)입니다.
- 모델은 단면을 고를 수 있는 자리를 `sliceable`로 말합니다. 축마다 단면이 성립하는 `id`를 분류의 차례로 담고, `metric`은 큐브의 항목 다음에 계좌 단위 항목이 옵니다. 큐브에서 빠진 항목, 넣지 않은 계좌, 조합 항목이 없을 때의 상품은 들어 있지 않습니다. 단면을 읽는 쪽이 칸을 훑어 자리를 모으지 않아도 되도록 모델이 말하고, 어느 보기에서나 같은 격자면 같은 값입니다. `sliceable`에 든 `id`로는 언제나 단면이 성립하고, 든 것이 아니면 `not_in_cube`입니다. 계산은 단면의 표를 짜는 `src/view/slice-table.ts`의 계획(`planSlice`)과 같은 표를 쓰므로 둘이 어긋나지 않습니다.
- 정면에서는 모델이 `focus`(`CubeFocus`)를 가집니다. `center`는 단면의 칸이 놓인 범위의 가운데, `toward`는 단면에서 보는 쪽으로 가는 단위 벡터, `up`은 화면의 위쪽, `width`와 `height`는 단면의 칸이 화면의 가로와 세로로 차지하는 크기(칸 하나가 1)입니다. 방향은 `src/view/front.ts`의 표 하나가 축마다 정합니다. `toward`는 항목 단면에서 `+z`, 계좌 단면에서 `-x`(왼쪽에서 봅니다), 상품 단면에서 `+y`입니다. `up`은 상품 단면에서 `-z`이고 나머지는 `+y`입니다. 그래서 어느 단면이든 화면의 오른쪽(`up` × `toward`)으로 계좌나 항목이, 아래쪽으로 상품이나(상품 단면에서는) 항목이 분류의 순서대로 늘어납니다. 정면의 단면 칸은 `label`(2D 표와 같은 글자와 각주 번호 `marks`)을 가집니다. 번호는 단면의 칸을 `Slice`의 표와 같은 순서로 읽어 매기므로 `view.slice`의 같은 칸과 같습니다. 글자가 없는 칸, 흐린 칸, 정면이 아닌 보기의 칸에는 `label`이 없습니다.
- 정면에서는 단면의 행과 열에 `headers`(`CubeHeader`)가 하나씩 붙습니다. 축, `id`, 분류의 이름 `text`, 자리 `at`, 글자가 자라는 방향 `away`입니다. 자리는 그 줄의 좌표를 따르고 단면과 같은 판 위입니다. 바깥쪽 거리는 그 이름들이 붙는 칸에서 잽니다. 계좌 단면에서 상품과 위의 항목의 이름은 판을 뺀 칸에서, 판의 이름은 판의 칸에서 한 칸 밖입니다. 판은 자기 항목의 수로 가운데를 맞추므로 위의 칸보다 넓을 수 있고, 판까지 재면 상품의 이름이 자기 줄에서 떨어지기 때문입니다. 보는 사람의 왼쪽(`toward` × `up`)에는 `up` 방향으로 늘어선 줄(`away`가 왼쪽)이, 위에는 가로로 늘어선 줄(`away`가 `up`)이 놓입니다. 계좌 단면의 판에는 따로 열이 있으므로 계좌 단위 항목의 이름은 판의 아래(`away`가 `-up`)에 놓입니다. 고정한 축의 이름은 붙이지 않습니다. 정면이 아니면 `[]`입니다.
- `CubeModel`은 `accounts`(큐브에 든 계좌), `cells`, `axes`, `view`, `headers`입니다. 칸은 좌표의 ID, 자리 `at`, 모양(`block` 또는 `empty`)을 가지고, 블록만 색의 이름 `tone`을 가집니다. 빈칸에 색이 있는 상태는 타입이 막습니다. 빈칸도 자리와 함께 모델에 남습니다.
- 자리는 칸 하나가 1인 단위이고 큐브의 가운데가 원점입니다. 계좌는 x, 상품은 y, 항목은 z입니다. 첫 상품이 위, 첫 항목이 뒤입니다. 항목은 z가 커지는 쪽으로 분류의 순서대로 놓이고 계좌 단위 항목도 같습니다. 계좌 단위 항목의 칸은 단면에 딸려 올 때만 있고, 가장 아래 상품 줄 바로 아래(칸의 4분의 1만큼 틈을 둔 높이, `src/view/cube.ts`의 `PLATE_DROP`)에서 계좌와 x를 함께 씁니다.
- 표시의 종류에서 모양과 색으로 가는 길은 `DisplayKind`를 키로 하는 표 하나입니다. 종류를 더하면 표에 적기 전에는 컴파일되지 않습니다.
- 그 항목 자신의 규칙이 답한 칸이 하나도 없는 항목은 모델에서 빠집니다. `status: 'resolved'`인 칸은 그 항목의 규칙이 답한 것입니다. `eligibility` 자신의 불가도 `resolved`의 `ineligible` 건으로 오고, 해당 없음이나 다른 상태의 건도 규칙이 있는 것이므로 항목을 남깁니다. 규칙 없음(`status: 'unknown'`)은 답이 아닙니다. 거래 불가(`status: 'ineligible'`)는 거래할 수 없는 조합의 모든 항목이 `eligibility` 규칙에서 물려받는 결과라서 상태만으로는 답인지 알 수 없습니다. 그래서 `Matrix.ruled`가 그 칸에 항목 자신의 규칙이 있다고 할 때만 답으로 셉니다. 거래 불가에 가린 규칙은 `tools/check-dataset.mjs`가 `data/`에서 막지만 `createMatrix`는 막지 않기 때문입니다. `ruled`는 `resolved` 칸으로 이미 남은 항목에는 묻지 않습니다. 판정은 `src/view/input.ts`의 `ruledMetrics` 하나이고, 큐브의 칸, `sliceable`, 단면의 표가 모두 이것을 씁니다.
- 틀(`frame`, `CubeFrame`)은 축을 그릴 상자를 `min`과 `max` 두 점으로 말합니다. 전체 배치에서 블록(`shape: 'block'`인 조합 칸)이 차지하는 범위에, 가장 바깥 블록의 중심에서 모든 방향으로 같은 거리(`src/view/cube.ts`의 `FRAME_MARGIN`)만큼 여백을 둔 상자입니다. 여백은 블록의 반 변에 약간의 공기를 더한 값이라 틀의 모서리가 블록의 면에 닿지 않습니다. 칸 전체가 아니라 블록의 범위를 기준으로 하는 것은 바깥 칸이 비어 있는 일이 많아서, 격자의 가장자리에 틀을 두면 그려진 블록에서 떨어진 빈 곳에 뜨기 때문입니다. 단면에서도 단면을 빼내기 전의 배치를 기준으로 하므로 틀은 전체 보기와 같고, 판의 칸은 범위에 들지 않으며, 빠진 단면은 틀 밖에 섭니다. 정면과 블록이 하나도 없는 큐브에는 `frame`이 없습니다.
- 축(`CubeAxis`)은 제목만 가집니다. 큐브에 줄마다 붙는 이름이 없는 대신 축마다 제목 하나를 놓으려고 모델이 내놓는 것이고, 계좌, 상품, 조합 항목의 차례입니다. 틀이 있을 때만 있으므로 정면, 블록이 없는 큐브, 조합 항목이 하나도 없는 큐브에서는 `[]`입니다. 계좌 단위 항목에는 어느 보기에서도 축이 없습니다. 제목 `text`는 고정된 낱말(`vocabulary.ts`의 `AXIS_TITLES`)입니다. 막대가 틀의 어느 모서리를 따를지와 제목이 어디에 놓일지는 모델이 정하지 않고 렌더러가 틀과 시점에서 정합니다. 선과 모서리 후보를 모델이 내던 모양은 #90에서 틀로 바꾸며 없앴습니다.
- 칸은 좌표로 가리킵니다. 좌표는 바뀌지 않으므로 따로 ID를 만들지 않고 `CellRef`(`account`, 있으면 `product`, `metric`)가 칸의 ID입니다. `view.cube`는 `selection`(`CellRef`)을 받아 그 칸의 `selected`를 `true`로 둡니다. 흐려진 칸, 모델에 없는 칸(넣지 않은 계좌, 뺀 항목, 보기에 나오지 않는 판의 칸), 모양이 틀린 값은 어느 칸도 선택하지 않으며 오류도 아닙니다. 블록이 없는 빈 칸은 고를 수 있습니다. 계산은 `src/view/selection.ts`의 함수 하나입니다.
- 렌더러가 알아야 하는 것은 이 모델이 전부입니다. 렌더러에는 계좌 이름도 축의 크기도 없습니다.

### 렌더러

`createRenderer(canvas, appearance)`는 `src/renderer/`에 있고 공개 진입점에서 내보내지 않습니다. 엔진만 씁니다.

- WebGL2 컨텍스트를 직접 얻어 보고, 얻지 못하면 `{ ok: false, reason: 'webgl_unavailable' }`를 돌려줍니다. 던지지 않습니다.
- 블록은 모서리를 둥글린 상자(`RoundedBoxGeometry`)에 `MeshPhysicalMaterial`을 입힌 `InstancedMesh`이고 빈칸은 아무것도 그리지 않습니다. 메시는 둘입니다. 단단한 메시는 흐리지 않은 블록, 옅은 메시는 모델의 `dimmed` 블록과 흐려지는 중인 블록을 그립니다(`cells.ts`). 옅은 메시는 반짝임이 없는 무광 재질이고 불투명도 0.12로 깊이를 쓰지 않으므로 뒤의 블록이 비칩니다. 정면 보기에서는 흐린 블록의 흐림이 한 단계 더 나아가 불투명도 0으로 끝나고(`GONE_FADE`), 움직임이 끝나면 어느 메시에도 그리지 않습니다. 흐림은 칸의 값 하나(`Placed.fade`)이고 어느 값이 목표인지는 모델의 보기가 정하므로(`placedOf`) 움직임의 보간이 그대로 쓰입니다. 불투명도는 인스턴스마다 `instanceAlpha` 속성으로 읽습니다. 포인터로 고르는 것은 단단한 메시뿐이라 흐린 블록은 가리켜지지 않습니다. 흐린 블록이 단단한 블록보다 앞에 있으면 그 뒤에 비치는 블록도 가리켜지지 않습니다. 두 메시를 모두 맞혀 더 가까운 쪽으로 정하며, 이 판단(`frontmost`)은 `pick.ts`의 순수 함수입니다. 시점과 배치가 칸이 채워질 때 흔들리지 않도록 범위(`cellExtent`)는 빈칸과 흐린 칸도 덮습니다.
- 틀과 축은 세 부분으로 나뉘고 `axes.ts`가 이어 붙입니다. `frame.ts`는 틀의 열두 모서리를 옅은 가는 선으로 그립니다. 모서리 목록은 상자에서 내는 순수 함수(`frameEdges`)입니다. 선은 테마의 글자색을 `palette.ts`의 `THEME_COLORS[테마].axes.frame` 불투명도로 빛에 상관없이 그대로 쓰고, 깊이는 따지되 쓰지 않아 블록 뒤에서는 가려집니다. `bracket.ts`는 한 꼭짓점에서 만나는 세 막대와 꼭짓점의 부드러운 이음입니다. 막대의 양 끝은 틀과 꼭짓점에서 내는 순수 함수(`bracketBars`)가 정합니다. 막대는 끝이 둥글고 틀의 선보다 굵으며 꼭짓점에서 멀어질수록 옅어지고(`axes.bar`의 `near`에서 `far`) 가볍게 빛을 받습니다. `pill.ts`는 제목 배지입니다. 배지는 바탕과 테두리가 없는 글자뿐이며, 이름은 처음 만든 둥근 배지에서 남은 것입니다. 틀이 거슬리면 `axes.ts`에서 `buildFrame` 한 줄을 빼면 틀만 사라지고 막대와 배지는 남습니다. 이 모양은 #90에서 선이 보기 좋지 않다는 지적에 따라 정했습니다. 앞의 화살표(#51)와 화살촉 없는 선(#90)은 모서리 후보와 점수로 모서리를 고르던 코드(`chooseEdge`, `edgeRank`, `fitEdge`)와 함께 없앴습니다.
- 시점을 맞추는 범위는 칸과 틀과 시작 시점에서 세 배지가 놓일 자리입니다(`axes.ts`의 `pillExtent`). 배지의 자리는 시작 방향에서 정한 꼭짓점을 기준으로 시점 없이 평면에서 어림하므로, 다른 방향에서 다시 맞출 때는 근사입니다. 가로세로 비 0.5, 1, 2.4에서 틀과 배지가 잘리지 않음을 시험이 지킵니다.
- 꼭짓점은 카메라가 큐브를 보는 방향에서만 정합니다(`corner.ts`의 `chooseCorner`, 순수 함수). 방향의 부호를 따라 카메라에 가장 가까운 꼭짓점을 고르고, 가까운 꼭짓점이 둘이면(정면으로 마주 볼 때) 화면 왼쪽의 것을 조금 더 쳐 줍니다. 그 꼭짓점에서 뻗는 세 막대는 모두 카메라 쪽 면의 모서리라 보이고 끝이 큐브의 윤곽에 닿으므로, 세 배지가 블록 바깥에 놓입니다. 처음에는 카메라가 위면 아래, 옆에서는 화면 왼쪽의 가까운 꼭짓점을 시험했으나, 세 막대 가운데 하나가 블록 뒤로 들어가 그 제목을 둘 수 없어 바꿨습니다. 보이는 막대가 둘 미만인 꼭짓점은 후보에서 뺍니다. 앞서 고른 꼭짓점은 다른 꼭짓점이 `HYSTERESIS`보다 더 가까울 때만 바꾸므로 시점을 조금 돌려서는 바뀌지 않습니다. 바로 위나 아래에서는 화면의 왼쪽을 방향에서 읽을 수 없어 앞서 고른 가로 쪽을 지키고 위아래만 옮깁니다. 새 모델로 다시 그릴 때는 앞의 꼭짓점을 이어받아(`Axes.corner`) 모델이 바뀐다고 꼭짓점이 움직이지 않습니다. 세 축은 늘 함께 움직이고, 그릴 때마다(`face`) 꼭짓점을 정해 막대를 옮기므로 바뀔 때는 한 번에 바뀝니다. 움직임 중에도 같습니다.
- 배지는 막대의 먼 끝(꼭짓점의 반대쪽 끝) 너머에 놓입니다. 막대의 두 끝을 화면에 투영해 막대가 화면에서 뻗는 방향을 구합니다. 막대가 거의 점으로 보이거나 틀의 가운데 쪽으로 뻗어 끝나면(가파르게 내려다볼 때의 먼 끝) 틀의 가운데에서 멀어지는 쪽을 씁니다(`pill-spot.ts`의 `outwardOf`). 배지는 그 방향으로 끝에서 간격을 두고 자라므로 막대를 덮지 않습니다. sprite의 어느 점을 자리에 둘지는 방향이 정합니다. 거의 가로로 뻗으면 가까운 가로 끝을 두고 세로로 가운데를 맞추고, 거의 세로로 뻗으면 가까운 세로 끝을 두고 가로로 가운데를 맞추고, 비스듬하면 가까운 모서리를 둡니다(`pillAnchor`). 상자가 블록(투영한 중심에 칸 한 변의 0.75배를 반지름으로 한 원 하나)이나 앞선 배지와 겹치면 같은 방향으로 한도(`axes.ts`의 `PILL_PUSH`) 안에서 더 밀고, 그래도 겹치면 그 배지를 숨깁니다. 막대를 따라 밀 뿐 다른 모서리를 찾아 옮기지 않습니다. 이 계산(`placePill`)은 가로와 세로의 단위가 같은 화면 좌표의 순수 함수이고, 블록의 투영은 `overlap.ts`가 맡습니다. 겹침을 보는 블록은 흐리지 않은 블록이라 흐린 칸 위에는 배지가 놓일 수 있습니다. 배지의 세계 크기는 카메라와 끝 사이의 거리에 비례해 키워서 세 배지가 큐브 가운데의 배지와 같은 크기로 보이게 하고, 깊이를 따지지 않아 늘 맨 위에 그립니다. 글자는 배지 높이의 절반 남짓입니다.
- 포인터가 가리킨 블록은 `Raycaster`로 `InstancedMesh`를 맞혀 찾고, 맞힌 인스턴스 번호가 블록 칸의 순서(`blockCells`)로 칸을 가리킵니다. 가리킨 블록은 색을 흰색 쪽으로 밝히고 글자색의 얇은 윤곽선 상자를 두릅니다(`highlight.ts`). 마우스가 canvas 위에서 움직일 때만 찾고, 터치 포인터와 버튼이 눌린 동안, 곧 끌 때는 찾지 않습니다. 포인터가 canvas를 떠날 때, 끌기를 시작할 때, 렌더러를 풀 때는 가리킴을 지웁니다. 버튼을 떼면 그 자리에서 다시 찾으므로, 블록을 눌러 고른 뒤에 포인터를 움직이지 않아도 그 블록이 다시 가리켜집니다. `show`로 모델이 바뀔 때와 다시 잠가 면을 마주 보는 움직임이 시작될 때도 가리킴을 지우고 듣는 쪽에 `undefined`를 알리지만 포인터의 자리는 기억합니다. 움직임이 끝나면(움직이지 않고 바로 바뀌면 그때) 그 자리에서 다시 찾으므로, 포인터를 움직이지 않아도 그 밑의 블록이 다시 가리켜집니다. 풀 때는 듣는 쪽에 `undefined`를 먼저 알리고 나서 듣는 쪽을 놓습니다. 가리킨 블록이 바뀐 때에만 다시 그립니다. 시점이 바뀌면(자동 회전, 확대) 같은 자리의 포인터로 다시 찾으므로 블록이 포인터 밑에서 움직여도 다음 그림에서 따라옵니다. 포인터 연결은 `hover.ts`, 프레임 반복(`requestAnimationFrame`의 사슬 하나)은 `frame-loop.ts`, 컨텍스트와 장면 만들기는 `scene.ts`에 있고 `renderer.ts`는 이들을 이어 붙입니다. `onHover(listener)`는 듣는 쪽 하나만 두고, 블록 위의 움직임마다 칸의 좌표(`CellRef`)와 canvas 왼쪽 위에서 잰 CSS 픽셀 좌표를 알립니다. 포인터는 그대로이고 시점만 바뀌었으면 가리킨 블록이 바뀐 때에만 알립니다. 그래서 자동 회전 중에도 프레임마다 알리지 않습니다. 이 판단(`hoverNotice`)은 `highlight.ts`의 순수 함수입니다.
- 모델에서 `selected`인 칸에는 가리킴의 윤곽선과 따로, 계속 남는 윤곽선을 그립니다(`selection.ts`). 상자 셋을 블록에 바짝 붙여(블록의 1.02배에서 1.06배) 겹쳐 가리킴의 윤곽선보다 굵게 그립니다(WebGL의 선은 한 픽셀 굵기뿐입니다). 가리킴의 윤곽선은 그 바깥(1.12배)에 놓이므로 고른 블록을 가리켜도 두 선이 겹쳐 가려지지 않습니다. 깊이를 따져 그리므로 블록 뒤쪽의 모서리는 그 블록에 가려 보이지 않고, 앞에 다른 블록이 있으면 윤곽선도 가립니다. 깊이를 따지지 않고 모든 모서리를 보이게 그려 봤으나 상자의 뒤쪽 선까지 비쳐 어색했습니다. 색은 `palette.ts`의 테마별 `selected`입니다. 어느 색조와도, 가리킴의 윤곽선(글자색)과도 RGB 거리 100 이상이 되도록 정했고 테스트가 지킵니다. 블록이 없는 빈 칸에도 그리며, 움직이는 동안에는 칸이 놓인 자리를 따라갑니다. `placedOf`는 블록이 없는 빈 칸의 자리도 담으므로, 움직이는 중에 어느 칸을 골라도 윤곽선이 움직임과 함께 갑니다. 선택은 칸의 자리에 들어가지 않습니다. 모델에 선택한 칸이 없으면 윤곽선을 숨깁니다. 앞의 모델과 선택만 다른 모델(`onlySelectionDiffers`)을 받으면 칸을 다시 놓지도 시점을 바꾸지도 않고 윤곽선만 옮깁니다. 선택은 시점을 바꾸는 일이 아니기 때문입니다.
- `onHover`와 `onPick`이 모델의 칸(`CubeCell`)이 아니라 좌표만 알리는 것은, 선택만 다른 모델을 받으면 렌더러가 칸을 다시 놓지 않아 그 칸 객체의 `selected`가 앞 모델의 값으로 남기 때문입니다.
- 칸을 고르는 누름은 canvas의 `pointerdown`, `pointermove`, `pointerup`으로 가려냅니다(`pick.ts`). 누른 자리에서 정한 거리보다 덜 움직이고 같은 포인터가 뗐을 때만 누름입니다. 거리는 마우스와 펜이 `CLICK_SLOP`(5 CSS 픽셀), 손가락이 `TOUCH_SLOP`(10 CSS 픽셀)입니다. 손가락은 마우스만큼 가만히 있지 못하기 때문입니다. 기본 포인터의 주 버튼만 세고, 둘째 손가락이 닿거나 움직임이 넘으면 끌기이므로 돌리거나 확대한 것은 고르는 일이 되지 않습니다. 정면에서 회전을 잠가 카메라가 돌지 않아도 같은 규칙입니다. 판단은 눌린 자리와 뗀 자리와 포인터의 번호와 종류만 보는 순수 함수(`isClick`)이고, 맞힌 블록을 찾는 일은 가리킴과 같은 `Raycaster`와 같은 단단한 블록입니다. 그래서 흐려진 블록도, 흐려진 블록 뒤에 비치는 블록도 고르지 않습니다. 흐려진 블록 위를 누르면 앞에 단단한 블록이 없는 한 아무 일도 없고(선택이 그대로입니다), 아무 블록도 없는 곳을 누르면 `onPick`은 `undefined`로 알립니다. 블록이 움직이는 중에 시작한 누름은 알리지 않습니다. 누르는 순간 `OrbitControls`가 움직임을 끝내고 뗄 때는 블록이 멈춰 있어도 그렇습니다. 그래서 누름이 움직임 중에 시작했는지는 `pointerdown`에서 정하고(`createClick`의 `busy`), 렌더러는 `OrbitControls`가 그 누름으로 움직임을 끝냈는지도 함께 답합니다. 두 듣기의 순서에 기대지 않으려는 것입니다. `Renderer.onPick(listener)`가 하나뿐인 듣는 쪽을 정하고 칸을 `CellRef`로 알리며, `dispose`가 듣는 쪽과 canvas의 듣기를 모두 풉니다.
- 빛은 `RoomEnvironment`를 `PMREMGenerator`로 구운 환경광, 따뜻한 주광, 뒤쪽의 차가운 윤곽광, 약한 주변광, 카메라를 따라다니며 보는 쪽을 비추는 정면광입니다. 주광과 윤곽광은 자리가 고정되어 있어, 왼쪽에서 마주 보는 계좌 단면처럼 두 빛이 닿지 않는 면은 정면광이 없으면 어둡습니다. 톤매핑은 ACES Filmic입니다. 환경 텍스처는 렌더러를 풀 때 함께 풉니다. 구운 뒤의 방은 `disposeTree`로 풉니다. `RoomEnvironment.dispose`는 방의 `InstancedMesh`가 쓰는 버퍼를 남기기 때문입니다.
- 모습(`Appearance`)은 테마와 배경 둘입니다. 테마는 `dark`(기본)와 `light`이고 글자색과 채운 배경의 색을 정합니다. 배경은 `transparent`(기본)와 `filled`입니다. 채운 배경을 기본으로 두었으나(#51) 쓰고 나서 투명을 기본으로 바꿨습니다(#90). 투명이면 canvas 뒤의 페이지가 배경이므로 바탕을 까는 것은 쓰는 쪽이고, 테마는 그 바탕에 맞게 골라야 합니다. 어두운 바탕에는 `dark`, 밝은 바탕에는 `light`입니다. 테마별 색은 `palette.ts`의 표 하나에 있고 테마를 더하면 모든 칸을 채우기 전에는 컴파일되지 않습니다. 블록의 색은 테마와 상관없이 표 하나를 씁니다.
- 채운 배경은 세로로 변하는 바탕과 큐브 뒤의 옅은 빛을 `CanvasTexture` 하나에 한 번 그린 것(`background.ts`)이고, 렌더러를 풀 때 함께 풉니다. `transparent`는 알파가 있는 컨텍스트에 투명으로 지우고 `scene.background`를 두지 않아 canvas 뒤의 페이지가 비칩니다. 환경광은 그대로 둡니다.
- 회전, 확대, 터치는 Three.js의 `OrbitControls`가 맡습니다.
- 멈춰 있으면 다시 그리지 않습니다. 모델이 바뀔 때, 시점이 바뀔 때, 크기가 바뀔 때만 그립니다. 움직이는 중이거나 자동 회전을 켠 동안에만 `requestAnimationFrame`의 반복이 돌고 프레임마다 그립니다. 자동 회전은 화면의 재생 빈도와 상관없이 같은 빠르기로 돌도록 `requestAnimationFrame`의 시각으로 잰 프레임 사이의 초를 `OrbitControls.update`에 넘깁니다. 켠 뒤 첫 프레임은 돌지 않고, 탭이 숨었다 돌아온 것 같은 긴 공백은 한 프레임에 0.1초까지만 셉니다(`spin.ts`).
- canvas의 크기는 `ResizeObserver`로 따라가고, 픽셀 비율은 2를 넘기지 않습니다. 그리는 버퍼의 크기는 canvas의 `width`와 `height` 속성에 쓰는데, 페이지가 CSS로 크기를 정하지 않은 canvas는 이 속성으로 자기 크기를 정하므로 크기가 바뀔 때마다 다시 커집니다. 그래서 처음 크기를 얻을 때 속성을 바꾸면 화면의 크기가 따라 바뀌는 쪽(가로, 세로)을 지금 크기로 CSS에 고정합니다. CSS로 크기를 정한 canvas는 그대로 두어 담은 영역을 따라갑니다.
- `show`는 앞의 모델과 같은 칸이 다른 자리에 있으면 바로 바꾸지 않고 450ms 동안 움직입니다(`MOVEMENT_MS`). 칸은 계좌, 상품, 항목의 ID로 짝지어, 자리가 보간되고 흐려지는 칸은 옅은 모습으로 흐려지며(정면으로 갈 때는 사라지며) 시점도 함께 움직입니다. 빠르다 느려지는 ease-in-out입니다. 새 모델에만 있는 칸은 처음부터 있고 앞 모델에만 있던 칸은 바로 사라집니다(넣을 계좌가 바뀐 경우). 첫 그림, 그리고 `prefers-reduced-motion: reduce`가 맞을 때는 움직이지 않고 한 번에 바뀝니다. 이 설정은 `show`마다 확인합니다.
- 움직이는 중에 `show`가 다시 오면 움직임을 취소하고 지금 그려진 중간 모습(칸의 자리와 흐림, 시점)에서 새로 시작합니다. 앞의 목표로 갔다 가지 않으므로 튀지 않습니다. 다만 새 시점을 정할 때 사용자가 보던 시점으로 치는 것은 그려진 중간 시점이 아니라 앞의 움직임이 가던 시점입니다. 그래서 범위가 같은 보기로 곧바로 다시 바꿔도 카메라가 중간에 멈추지 않고, 움직이는 중에 정면에 들어갔다 나와도 중간 시점으로 돌아가지 않습니다. 계산(`motion.ts`)은 화면이 없는 순수 함수입니다. 움직임은 "처음, 끝, 시작 시각, 시간"의 값이고 `frameAt`이 시각의 모습을, `retarget`이 지금 모습에서 시작하는 새 움직임을 돌려줍니다. 시점은 위치가 아니라 시선이 가는 점, 시선이 오는 방향, 거리로 보간하므로 방향이 바뀌어도 큐브를 가로지르지 않습니다. 방향은 `OrbitControls`가 쓰는 두 각(`+y`에서 내려온 각과 `+y`를 도는 방위각)으로 보간하므로 움직이는 동안에도 그림이 기울지 않습니다. 시점은 화면의 위쪽(`CameraPose.up`)도 가집니다. 바로 위나 아래에서 보는 시점은 방향만으로는 방위각이 없으므로 방위각을 위쪽에서 읽습니다. 움직이는 동안에는 가리킴을 알리지 않고, 자동 회전은 쉬며, 사용자가 끌기 시작하면 움직임을 곧바로 끝냅니다. canvas의 모양이 바뀌면 끝나는 시점만 새 비로 다시 맞추고 움직임은 이어 갑니다.
- 시점은 보기에 따라 정합니다. 전체와 단면 사이에서는 사용자가 보던 시선의 방향을 두고 거리와 시선이 가는 점만 새 범위에 맞춥니다(`startView`의 방향 인자). 범위가 같으면 시점을 건드리지 않습니다. 정면에 들어갈 때 그 앞의 시점을 기억하고, 정면을 나오면 범위가 같을 때 그 시점으로 돌아갑니다. 범위가 달라졌으면 기억한 방향으로 새로 맞춥니다. 처음 그린 것이 정면이라 기억한 시점이 없으면 기본 방향으로 맞춥니다.
- 정면에서는 카메라가 `focus.center`의 판 위에서 `-toward`를 보고 `focus.up`이 위가 되도록 섭니다. 거리는 면의 가로세로와 이름이 들어갈 자리가 이 canvas의 가로세로 비에서 화면에 다 들어오는 값이고, 이름이 한쪽으로 치우치면 시선이 같은 판 안에서 그쪽으로 옮겨집니다(`camera.ts`의 `frontView`, 순수 함수). 면을 마주 본 채로 canvas의 크기가 바뀌면 다시 맞춥니다. 잠금을 풀고 돌렸거나 확대했으면 다른 보기처럼 확대 한도만 고치고 시점은 그대로 둡니다. `resetCamera()`는 면을 마주 보는 시점으로 돌아갑니다. 사용자는 끌어서 돌릴 수 있습니다. `OrbitControls`의 위쪽은 `+y`로 고정이라, 위에서 내려다보는 상품 단면은 시선이 `+y`와 나란합니다. 컨트롤은 이때 방위각을 0으로 두므로 화면의 위쪽이 `-z`, 곧 큐브의 뒤쪽이 되어 `focus.up`과 같습니다. 이 정면으로 들어가고 나오는 움직임은 방위각을 처음부터 0까지 이어서 돌리므로 그림이 움직임 내내 조금씩 돌고, 마지막 프레임이나 첫 프레임에 한 번에 돌아가지 않습니다.
- 정면의 칸 글자는 `label`이 있는 칸마다 칸의 앞면에 붙는 평면 하나입니다(`front.ts`). 글자는 블록이면 색에 맞는 글자색(`palette.ts`의 `TONE_INK`, 대비를 시험으로 지킴), 빈칸이면 테마의 글자색입니다. 각주 번호는 글자 뒤의 작은 위 첨자입니다. 칸의 너비에 글자를 맞추는 계산(`fit-text.ts`)은 순수 함수입니다. 한 줄로 크기가 칸에 맞게 줄고, 두 줄이 한 줄보다 1.25배 넘게 크게 해 주면 두 줄로 나눕니다. 띄어쓰기에서, 띄어쓰기가 없으면 숫자와 단위 사이나 물결표 뒤에서 나누고, 숫자가 든 글자는 그 밖에서 나누지 않습니다. 글자는 정면으로 들어가는 움직임의 끝에서 나타나고, 정면을 나갈 때는 곧바로 사라집니다.
- 정면의 이름(`model.headers`)은 글자가 `at`에서 한 칸 안쪽(칸의 가장자리에서 조금 떨어진 곳)에서 시작해 `away` 쪽으로 자랍니다. 행의 이름은 오른쪽 끝을 면에 맞추고, 열의 이름은 가로로 칸 위(판은 아래)에 가운데를 맞춥니다. 이름 하나라도 한 칸 너비보다 길면 모든 열의 이름을 45도로 기울입니다. 자리 계산(`header-layout.ts`)은 순수 함수이고, 이름이 차지하는 범위는 시점을 맞출 때 면과 함께 화면에 넣습니다. 이름도 글자와 함께 나타납니다. 3.2칸보다 긴 이름은 그 너비에 맞게 글자가 줄어듭니다.
- 정면에서 `frontLocked`이면 끌어도 카메라가 돌지 않습니다(`OrbitControls.enableRotate`가 거짓). 돌릴 수 있는지는 보기의 모드와 잠금만으로 정하는 순수 함수(`rotation.ts`의 `mayRotate`)입니다. 움직이는 중의 끌기는 먼저 움직임을 끝내고 같은 규칙을 따르므로 움직임 여부는 판단에 들어가지 않습니다. 정면이 아니면 언제나 돌릴 수 있습니다. 확대와 두 손가락 확대, `resetCamera()`는 잠겨 있어도 됩니다. 정면에서 잠금을 풀면 바로 돌릴 수 있고, 시점을 돌리거나 확대한 채 다시 잠그면 450ms 움직임으로 면을 마주 보는 시점으로 돌아갑니다. 이때 글자는 그대로 두고 시점만 움직입니다. 끌지 못해도 포인터를 움직이는 가리킴은 그대로 됩니다. 가리킴은 버튼이 눌린 동안만 지우고 `OrbitControls`의 조작에 기대지 않기 때문입니다.
- 자동 회전은 정면이거나 움직이는 중에는 쉬고, 끝나면 이어집니다. 사용자가 켜 둔 값은 그대로이고 바뀌는 것은 `OrbitControls.autoRotate`뿐입니다.
- 틀과 막대와 배지는 단면에서도 그립니다. 틀은 단면을 빼내기 전의 배치에 그대로 있고 빠진 단면은 틀 밖에 서므로 틀과 막대가 단면을 가리지 않습니다. 배지만 단면의 블록 위에 놓이게 되면 막대를 따라 밀리거나 숨습니다. 정면에서는 모델에 `frame`이 없어 아무것도 그리지 않습니다.
- canvas의 가로세로 비가 바뀌면 사용자가 마지막으로 맞춘 뒤 시점을 돌리거나 확대하지 않은 때에만 시점을 다시 맞춥니다. 다시 맞출 때는 기본 방향이 아니라 지금 보는 방향에서 맞추므로, 돌린 방향으로 단면에 맞춘 뒤 크기가 바뀌어도 방향은 그대로입니다. 사용자가 움직였으면 보던 시점을 두고, 전부 보이는 거리까지 물러날 수 있도록 확대 한도만 새 비에 맞춥니다. 정면을 나와 들어가기 전의 시점으로 돌아가면 그 시점이 사용자가 움직인 것이었는지도 함께 돌아옵니다. 움직였는지는 `OrbitControls`의 조작(`start`와 `end` 사이의 `change`)으로 정하고, 시점을 맞출 때 지웁니다. 크기가 0인 canvas에 붙였으면 처음 크기를 얻을 때 언제나 시점을 맞춥니다. 이 판단(`reframe`)은 `camera.ts`의 순수 함수입니다. 시점을 누가 정했는지(렌더러가 맞춘 시점인지 사용자가 움직인 시점인지)와 정면을 나올 때 돌아갈 시점은 값 하나(`camera-intent.ts`의 `CameraState`)입니다. 보기가 바뀔 때, 사용자가 움직일 때, 크기가 바뀔 때, 시점을 초기화할 때, 잠글 때 이 값이 어떻게 바뀌고 카메라가 어디로 가는지는 그 파일의 순수 함수가 정합니다.
- 색의 값은 `src/renderer/palette.ts`에 있습니다. 색각 차이에도 구분되는 Okabe-Ito 색에서 골랐습니다.
- 파일마다 아는 것이 하나입니다. `cells.ts`는 블록(단단한 것과 옅은 것), `overlap.ts`는 화면 좌표의 겹침, `axes.ts`는 틀과 막대와 배지를 잇고 그릴 때의 자리를 잡는 일, `frame.ts`는 틀, `bracket.ts`는 세 막대, `pill.ts`는 제목 배지, `pill-spot.ts`는 배지 자리의 화면 계산, `corner.ts`는 축이 만나는 꼭짓점 고르기, `highlight.ts`는 가리킨 블록의 강조, `background.ts`는 배경, `camera.ts`는 시작 시점, `camera-intent.ts`는 시점을 누가 정했는지와 보기가 바뀔 때 시점이 가는 곳, `spin.ts`는 자동 회전의 시간, `dispose.ts`는 자원 풀기, `motion.ts`는 보기가 바뀔 때의 움직임, `front.ts`는 정면의 글자와 이름, `fit-text.ts`는 칸에 글자를 맞추는 계산, `header-layout.ts`는 이름의 자리, `text-canvas.ts`는 글자를 그리는 canvas, `renderer.ts`는 이들을 잇는 일을 맡습니다.

### 엔진

`createEngine(matrix, { date })`는 canvas 없이 만들어집니다. 코드는 `src/engine/engine.ts`에 있습니다.

| 멤버 | 하는 일 |
|---|---|
| `state` | `{ date, accounts, view, selection?, autoRotate, frontLocked }`. `selection`은 고른 칸이 없으면 키가 없음. 바뀔 때마다 새 값이고 제자리에서 고치지 않음 |
| `cube` | 지금 큐브의 화면 모델 |
| `setAccounts(ids)` | 넣을 계좌를 바꾸고 큐브를 다시 배치. 없는 계좌는 `QueryError`이고 아무것도 바뀌지 않음 |
| `setView(view)` | 보기를 전체, 단면, 정면 가운데 하나로 바꾸고 큐브를 다시 배치. 큐브에 없는 단면이나 모양이 틀린 보기는 `QueryError`이고 아무것도 바뀌지 않음. 같은 보기면 알리지 않음 |
| `select(cell)` | 칸(`CellRef`)을 고르거나 `null`, `undefined`로 지움. 같은 칸이면 알리지 않음. 큐브에 없거나 흐려진 칸은 `QueryError`(`not_selectable`)이고, 모양이 틀린 칸은 `invalid_argument`(`key`가 `cell`, `expected`가 `CellRef`)이며 둘 다 아무것도 바뀌지 않음. `null`과 `undefined`는 언제나 됨 |
| `back()` | 정면에서 단면으로, 단면에서 전체로 한 걸음 나옴. 전체에서는 아무 일도 없고 알리지 않음 |
| `slice(options?)` | 지금 단면의 값(`Slice`)을 상태의 조회일과 넣은 계좌로 읽음. 전체 보기에서는 `undefined`. `options.situation`으로 상황을 고름 |
| `setAutoRotate(on)` | 자동 회전을 켜고 끔. 붙이기 전에 정해도 붙일 때 적용됨 |
| `setFrontLocked(on)` | 정면에서 끌어서 돌리는 것을 잠그거나 풂. 처음에는 잠금. 같은 값이면 알리지 않음. 보기를 바꾸거나 되돌려도 값은 그대로이고 붙이기 전에 정해도 붙일 때 적용됨 |
| `resetCamera()` | 시작 시점으로 되돌림. 붙이지 않았으면 아무 일도 없음 |
| `subscribe(listener)` | 상태가 바뀔 때마다 새 상태로 부름. 멈추는 함수를 돌려줌 |
| `subscribeHover(listener)` | 포인터가 가리킨 칸을 `CubeHover`로 알림. 블록 위에서 움직일 때마다 부르고 블록을 떠나거나 엔진을 풀거나 다시 붙이면 `undefined`로 부름. 멈추는 함수를 돌려줌 |
| `attach(canvas, appearance?)` | 그리기를 붙임. `appearance`는 `{ theme?, background? }`이고 기본은 `{ theme: 'dark', background: 'transparent' }`. 실패는 `{ ok: false, reason }` 값이고 엔진의 나머지는 그대로 쓸 수 있음 |
| `dispose()` | 그리기에 쓴 자원을 풂. 여러 번 불러도 같음 |

- `back`이 어디로 가는지는 `src/engine/view-state.ts`의 `stepBack` 하나가 보기의 모드마다 정하는 표(switch)이고, 보기는 값 하나이므로 정면을 나오면 같은 축과 `id`의 단면이 됩니다.
- 넣을 계좌가 바뀌어도 보기는 그대로입니다. 다만 단면의 계좌를 뺐거나, 단면의 항목이 남은 계좌로는 큐브에서 빠졌거나, 계좌를 모두 빼서 단면에 칸이 없으면 보기는 전체로 돌아갑니다. 정면이었어도 단면이 아니라 전체입니다. 새 큐브에서 보기가 성립하는지는 새 큐브의 `sliceable`을 읽어 정하고, 돌아가는 일까지 알림은 한 번입니다.
- 처음 넣는 계좌는 `grid`의 기본 선택, 곧 조회일에 시행 중인 규칙이 있는 계좌입니다.
- 같은 값으로 바꾸면 알리지 않습니다.
- 붙인 뒤 3D에서 칸을 누르면 `onPick`이 칸을 `select`에 넘깁니다. 빈 곳을 누르면 `select(undefined)`라서 선택이 지워집니다. 3D의 누름도 API의 `select`와 같은 길이므로 `subscribe`의 듣는 쪽이 같은 알림으로 알게 됩니다.
- 상태는 `change` 한 곳에서 바꾸고 알립니다.
- `CubeHover`는 계좌, 상품(판의 칸에는 없음), 항목의 ID와 이름, 칸의 값 `text`, 그리고 canvas 왼쪽 위에서 잰 CSS 픽셀 좌표 `x`, `y`입니다. 이름은 `matrix.taxonomy`에서 한 번 읽고, 분류에 없는 ID는 ID를 이름으로 씁니다. `text`는 2D 표가 그 칸에 쓰는 글(`view.display`의 `text`)을 상태의 조회일과 기본 상황으로 읽은 것이고, 빈 칸이면 빈 글입니다. 칸마다 한 번만 읽고 엔진이 살아 있는 동안 기억합니다. 글은 조회일과 칸만으로 정해지고 넣은 계좌나 보기로는 바뀌지 않으며, 조회일은 엔진을 만들 때 정해지기 때문입니다. 가리킴을 듣는 쪽이 없으면 칸을 읽지도 이름을 붙이지도 않습니다(`hoverRelay`). 출처, 조건, 기간은 담지 않습니다. 칸에서 이름으로 가는 계산(`hoverNamer`)은 `engine/hover.ts`의 순수 함수입니다. 가리킴은 `EngineState`가 아니므로 `subscribe`의 듣는 쪽에는 알리지 않습니다. 터치 화면에는 가리킴이 없고 누른 칸은 선택으로 알립니다.
- 다시 붙이면 앞의 렌더러를 먼저 없앱니다. 한 canvas에 렌더러 둘이 붙지 않게 하려는 것입니다.

### 확인 페이지

`pnpm --filter matrix-engine-typescript check`가 Vite로 `check/`를 띄웁니다. 루트의 `data/`를 읽어 엔진에 넘기고, 계좌 체크박스, 자동 회전, 시점 초기화, 색의 범례를 둡니다. 계좌 체크박스 옆에 보기를 고르는 칸을 둡니다. 축(전체, 계좌, 상품, 항목)을 고르는 select, 그 축에서 큐브에 든 자리를 고르는 select, "정면 보기" 체크박스, "정면에서 회전 고정" 체크박스(기본으로 켜짐, `engine.setFrontLocked`), "되돌리기" 버튼입니다. 자리의 이름은 분류에서 읽고, 자리는 `engine.cube.sliceable`에 있는 것만 나오므로 전체 보기에서도 계좌 단위 항목을 고를 수 있습니다. 칸들은 `engine.setView`와 `engine.back`을 부르고, `engine.subscribe`로 상태를 따라가므로 되돌리기나 계좌 변경으로 보기가 바뀌어도 맞습니다. 단면을 고르면 canvas 아래에 `engine.slice()`의 값을 조합 항목과 계좌 단위 항목의 HTML 표와 각주로 보입니다. 칸 위의 글자를 표와 눈으로 맞춰 보려는 것입니다. 블록을 누르면 `engine.select`로 고르고 빈 곳을 누르면 지웁니다. canvas 아래 한 줄에 고른 칸의 계좌, 상품(있으면), 항목의 이름과 값을 보이고 고른 칸이 없으면 없다고 적습니다. 단면의 표에서 칸을 누르면 그 좌표(행, 열, 단면의 축)로 `engine.select`를 부르고, 고른 칸의 표 칸에 테두리를 둡니다(색은 3D의 선택과 같은 `palette.ts`의 값). 엔진이 거절하는 칸(흐린 칸)은 아무 일도 하지 않습니다. 둘 다 `engine.subscribe`로 상태의 `selection`을 따라가므로 3D에서 고르든 표에서 고르든 맞습니다. `?view=slice|front&axis=account|product|metric&id=...`로 처음 보기를 정할 수 있고, 큐브에 없는 보기면 무시하고 전체를 봅니다. 블록을 가리키면 포인터 가까이에 계좌, 상품(판의 칸에는 없음), 항목의 이름과 값(`text`가 비면 값 줄은 없음)을 보이는 말풍선이 뜨고, 가리키는 것이 없거나 끄는 동안에는 숨습니다. 말풍선은 HTML이고 canvas 영역 밖으로 나가지 않으며 테마를 따릅니다. 페이지는 색의 범례를 위한 `palette.ts`를 빼면 `../src/index.ts`에서만 가져옵니다. `?date=YYYY-MM-DD`로 조회일을 정하고 기본은 오늘입니다. 엔진이 받지 않는 날짜(`2026-02-31` 같은)면 오늘로 보고, 날짜가 올바르지 않았다고 막대에 한 줄로 알립니다. `?theme=light|dark`와 `?background=transparent|filled`로 모습을 고르고 기본은 어두운 테마와 투명한 배경입니다. 페이지 자신의 색도 테마를 따르고, 큐브를 담은 영역에는 테마에 맞는 단색 바탕(어두운 테마는 짙은 남색 계열, 밝은 테마는 흰색에 가까운 색)을 깝니다. 그래서 인자가 없어도 읽을 수 있습니다. `?backdrop=stripes`는 투명이 정말 비치는지 보려고 그 영역에 줄무늬를 까는 개발용 인자입니다. 개발할 때 쓰는 페이지이고 예제가 아닙니다.

`check/host.html`은 확인 페이지가 만들지 않는 호스트의 조건을 눈으로 확인하는 페이지입니다. CSS 크기가 없는 canvas, 숨긴 채 붙였다가 보이는 canvas, 가리키는 동안 풀거나 다시 붙이는 canvas를 두고, 살아 있는 WebGL 객체의 수를 보입니다. `../src/index.ts`에서만 가져옵니다.

범례의 색은 `src/renderer/palette.ts`를 직접 가져옵니다. 색을 공개 API로 내보이는 방법은 예제(#55)에서 정합니다.

## 도구

- **테스트 실행기는 `node --test`입니다.** 루트가 이미 쓰고 있어 의존성이 늘지 않습니다.
- **엔진 테스트만 실행하려면 `pnpm --filter matrix-engine-typescript test`를 씁니다.** `src/`와 `test/`의 타입 검사를 한 뒤 `test/**/*.test.ts`에 맞는 파일을 실행합니다. 커밋하기 전에는 루트에서 `pnpm test`를 실행합니다.
- **Node가 `.ts`를 직접 실행합니다.** 빌드 없이 테스트합니다. Node v26.13.1에서 확인했습니다. CI도 Node 26을 씁니다.
- **타입 검사는 `tsc --noEmit`이고 넷으로 나뉩니다.** `tsconfig.json`은 `src/query`와 `src/view`를 `types: []`와 `lib: ["es2023"]`로 검사합니다. Node 타입도 DOM 타입도 없으므로 두 모듈에서 `require`, `process`, `document`를 쓰면 타입 검사가 실패합니다. `tsconfig.browser.json`은 `src/` 전체를 DOM 타입으로 검사합니다. Node 타입은 없으므로 `renderer`와 `engine`에서도 Node 전역은 쓸 수 없습니다. `test/tsconfig.json`은 `test/`를 Node 타입과 DOM 타입으로, `check/tsconfig.json`은 확인 페이지를 Vite의 타입으로 검사합니다. 설정이 공유하는 옵션은 `tsconfig.base.json`에 있습니다. 패키지의 `test` 스크립트가 네 검사를 차례로 실행한 뒤 테스트를 실행하므로 타입 오류가 있으면 `pnpm test`가 실패합니다.
- **검사용 파서는 `oxc-parser`입니다.** import 규칙과 `data/` 경로 검사가 소스를 구문으로 읽습니다. `typescript@7`은 안정된 파서 API를 내놓지 않아 따로 두었습니다. 개발 의존성이며 엔진의 실행 코드에는 들어가지 않습니다.
- **번들러는 Vite입니다.** #51에서 설치했고 확인 페이지를 띄우는 데만 씁니다. 설정은 `vite.config.ts`에 있습니다. 엔진을 묶어 내는 빌드는 아직 없습니다.
- **Three.js는 `renderer`만 씁니다.** 실행 의존성은 `three` 하나입니다.

Node가 `.ts`를 직접 실행하려면 소스가 두 가지를 지켜야 합니다. `tsconfig.base.json`이 둘 다 검사합니다.

- 지우기만 하면 JavaScript가 되는 문법만 씁니다. `enum`, `namespace`, 생성자 인자의 `public` 같은 문법은 쓰지 않습니다.
- 가져올 때 확장자 `.ts`를 적습니다.

### 화면 코드의 테스트

- `query`와 `view`는 화면 없이 `node --test`로 테스트합니다.
- `engine`의 상태가 바뀌는 순서도 화면 없이 테스트합니다. 그리기는 붙이지 않고 확인합니다.
- `renderer`는 화면 모델을 Three.js로 옮기는 일만 하도록 얇게 둡니다. 화면 없이 계산할 수 있는 부분(칸의 개수와 자리, 시작 시점, WebGL을 쓸 수 없을 때의 값)은 `node --test`로 테스트합니다. Three.js는 Node에서도 가져올 수 있습니다. 실제로 그려지는 모습은 확인 페이지에서 눈으로 확인합니다.
- `tsconfig.json`의 `lib`에는 DOM이 없습니다. `query`와 `view`에서 `document`나 `window`를 쓰면 타입 검사가 실패합니다. `renderer`와 `engine`은 `tsconfig.browser.json`이 DOM 타입으로 검사합니다.

## 검사

`pnpm test`가 아래 규칙을 확인합니다. 검사 코드는 `test/support/`에 있습니다.

| 규칙 | 테스트 |
|---|---|
| 엔진은 저장소의 다른 패키지에 의존하지 않음 | `test/package.test.ts` |
| 모듈은 표가 허락한 모듈과 패키지만 가져옴 | `test/boundaries.test.ts` |
| 다른 모듈과 `src/index.ts`는 모듈을 그 모듈의 `index.ts`로만 가져옴 | `test/boundaries.test.ts` |
| 엔진이 아는 `state`, `legal_status`, `review_status`, `situation`, 비율의 `base`의 값이 스키마와 같음 | `test/vocabulary.test.ts` |
| `view`가 외국 세금으로 가르는 세목이 분류에 있음 | `test/vocabulary.test.ts` |
| 공개 진입점이 내보내는 값이 정해진 다섯뿐임 | `test/public-api.test.ts` |
| 소스는 `node:` 모듈과 `src/` 밖의 파일을 가져오지 않음 | `test/boundaries.test.ts` |
| 소스는 `require`, `process`, `Buffer` 같은 Node 전역을 쓰지 않음 | `tsc -p .`와 `tsc -p tsconfig.browser.json`. Node 타입이 없어 실패 |
| `query`와 `view`는 DOM을 쓰지 않음 | `tsc -p .`. DOM 타입이 없어 실패 |
| `src/`에는 `.ts` 파일만 있음 | `test/boundaries.test.ts` |
| `src/` 최상위에는 `index.ts`만 있음 | `test/boundaries.test.ts` |
| 소스의 문자열에 `data/` 경로가 없음 | `test/data-paths.test.ts` |

import와 문자열 검사는 소스를 `oxc-parser`로 구문 분석해서 합니다. 주석과 설명 글 안의 낱말은 import나 문자열로 세지 않습니다. 정적 import, 다시 내보내기, 타입 자리의 `import('x')`, 따옴표나 치환 없는 템플릿 문자열로 쓴 동적 import를 모두 읽습니다. 경로를 글자로 알 수 없는 동적 import는 그 자체로 위반입니다.

`data/` 경로 검사는 문자열 하나, 또는 템플릿 문자열의 조각 하나에서 `data/`로 시작하거나 `/data/`를 담은 것을 찾습니다. `my-data/x`와 `metadata/kind`는 걸리지 않습니다. 문자열을 이어 붙여 만든 경로(`'da' + 'ta/'`)는 글자 검사로 알 수 없어 잡지 못합니다. 이런 경로는 리뷰에서 봅니다.

## 검토한 대안

- **Vitest.** 지켜보기, 브라우저 실행, 모의 객체가 있습니다. 지금 필요한 것은 실행과 비교뿐이라 의존성을 늘리지 않았습니다. 렌더러를 브라우저에서 자동으로 테스트해야 하면 다시 봅니다.
- **`tsc`로 빌드한 뒤 테스트.** 모든 TypeScript 문법을 쓸 수 있습니다. 빌드 결과물과 단계가 하나 늘어 택하지 않았습니다.
- **ESLint나 dependency-cruiser로 import 규칙 검사.** 규칙을 설정으로 적습니다. 지금 규칙은 표 하나와 테스트 하나로 충분해서 도구를 더하지 않았습니다.
- **정규식으로 소스 글자를 읽는 검사.** 처음에 택했고 도구를 늘리지 않으려는 이유였습니다. 리뷰에서 주석 속 `data/`와 문장 속 `import`를 위반으로 잘못 잡고, 주석이 낀 동적 import와 import 절은 놓치는 것이 확인되었습니다. 글자를 읽는 방식은 주석과 문자열을 구분하지 못하므로 정규식을 고치지 않고 파서로 바꾸었습니다. 도구가 필요 없다는 처음 판단이 틀렸습니다.
- **`typescript` 패키지의 API로 구문 분석.** `typescript@7`에는 안정된 파서 API가 없어 택하지 않았습니다.
- **Node 전역을 소스 검사로 잡기.** `process`와 `require`를 글자나 구문에서 찾는 방법입니다. `process.getBuiltinModule` 같은 우회를 모두 막지 못합니다. `src/`를 Node 타입 없이 검사하면 타입 검사기가 막으므로 그쪽을 택했습니다.
- **`renderer`가 `query`를 직접 가져오기.** 화면 모델에 옮겨 담는 일이 줄어듭니다. 상태를 해석하는 곳이 둘이 되어 택하지 않았습니다.
- **모듈을 나누지 않기.** 처음에는 파일이 적습니다. 화면 없이 테스트되는 부분을 검사로 지킬 경계가 없어 택하지 않았습니다.

## 지금 정하지 않은 것

- API의 이름과 인자. 각 기능 이슈
- 칸 선택이 화면 모델과 상태에 더하는 내용. 이슈 #54
- 조회일을 바꾸는 방법과 정부안 포함을 켜는 방법. #53을 보류해 정해지지 않았습니다. 예제에서 날짜를 고정할지, 날짜가 바뀔 때 예제가 엔진을 새로 만들지, 두 API만 따로 만들지를 이슈 #55를 시작하기 전에 정합니다
- 색을 공개 API로 내보이는 방법과 엔진을 묶어 내는 빌드. 이슈 #55
