# 한국 투자계좌 다차원 매트릭스

한국의 투자계좌, 금융상품, 세금, 수수료와 연도별 제도 변화를 3D 매트릭스로 탐색하는 프로젝트입니다. 계좌, 상품, 항목을 세 축으로 하는 큐브를 브라우저에 띄우고, 단면을 표로 봅니다.

같은 엔진을 TypeScript와 Three.js로 한 번, Rust와 WebAssembly로 한 번 만들고, 두 엔진을 비교합니다. 두 엔진은 서로 의존하지 않고, 엔진마다 그 엔진을 쓰는 예제가 있습니다.

## 구조

| 폴더 | 담긴 것 |
|---|---|
| `data/` | 규칙 데이터(JSON). 값의 원본 |
| `schemas/` | 데이터의 JSON Schema |
| `engines/typescript/` | TypeScript와 Three.js로 만든 엔진 |
| `engines/rust/` | Rust와 WebAssembly로 만든 엔진. 패키지로 냄 |
| `examples/typescript/` | TypeScript 엔진을 쓰는 예제 페이지 |
| `examples/rust/` | Rust 엔진을 쓰는 예제 페이지 |
| `tests/` | 계약 사례, 두 엔진의 동등성 검사, 데이터와 측정 도구의 테스트 |
| `tools/` | 데이터 검사, 비교 측정 도구 |
| `docs/` | 설계, 데이터, 화면, 비교 결과, 실행 안내 |

패키지 사이의 의존 규칙은 [REPOSITORY](docs/architecture/REPOSITORY.md)에 있습니다. 두 엔진의 안쪽 구조는 [TYPESCRIPT_ENGINE](docs/architecture/TYPESCRIPT_ENGINE.md)와 [RUST_ENGINE](docs/architecture/RUST_ENGINE.md)에 있습니다.

## 사용 방법

Node 26과 pnpm이 필요하고, Rust 예제에는 rustup 1.28 이상이 더 필요합니다. 도구와 버전, 3D를 쓸 수 없을 때의 화면, 문제가 생길 때 할 일은 [RUN_EXAMPLES](docs/guide/RUN_EXAMPLES.md)에 있습니다.

의존성을 설치합니다.

```sh
pnpm install --frozen-lockfile
```

TypeScript 예제를 띄웁니다.

```sh
pnpm --filter example-typescript dev
```

Rust 예제는 toolchain을 설치하고 패키지를 빌드한 뒤에 띄웁니다.

```sh
(cd engines/rust && rustup toolchain install)
pnpm run build:rust
pnpm --filter example-rust dev
```

전체 테스트를 돌립니다. 데이터 검사, 두 엔진과 예제의 테스트, 계약 사례, 동등성 검사가 모두 들어 있습니다. CI도 pull request마다 같은 명령을 돌립니다.

```sh
pnpm test
```

다른 웹 프로젝트에서 Rust 엔진을 쓰려면 패키지를 설치합니다. 방법은 [패키지 README](engines/rust/package/README.md)에 있습니다.

## 두 엔진 비교

두 엔진은 공개 API가 같고, 계약 사례에 같은 결과를 냅니다. 화면에서 보이는 차이는 거의 없고, 차이는 크기와 속도, 만드는 비용에 있습니다.

- **배포 크기.** 페이지가 받는 크기는 Rust가 큽니다. 대부분이 wasm입니다.
- **로딩.** 보통의 네트워크에서는 Rust가 블록을 조금 먼저 그립니다. 느린 네트워크에서는 받는 바이트가 많은 Rust가 늦습니다.
- **렌더링.** 두 엔진 모두 화면 주사율에 묶여 보이는 매끄러움은 같습니다. 프레임마다 쓰는 CPU 시간은 Rust가 깁니다.
- **상호작용.** 움직임이 있는 조작에서는 Rust가 바뀐 그림을 먼저 보입니다. 칸을 고를 때의 tooltip만 TypeScript가 빠릅니다.
- **개발 경험.** Rust 엔진이 소스와 테스트의 줄이 더 많고, 이슈와 PR도 더 많이 들었습니다.

숫자와 재는 법은 [RESULTS](docs/benchmark/RESULTS.md)와 [METHOD](docs/benchmark/METHOD.md)에 있습니다. 표는 원자료에서 만들므로 이 문서에 옮겨 적지 않습니다.

## 배포

### Rust 엔진 패키지

Rust 엔진은 패키지 `@gzupark/matrix-engine-rust`로 냅니다. npm 레지스트리가 아니라 GitHub Releases에 묶음(tarball)을 붙이고, 쓰는 쪽은 그 URL로 설치합니다.

```sh
npm install https://github.com/GzuPark/finance-kr-n-dim-matrix/releases/download/rust-v0.1.0/gzupark-matrix-engine-rust-0.1.0.tgz
```

위 명령은 가장 최근에 낸 버전을 설치합니다. 그 릴리스는 [최신 릴리스](https://github.com/GzuPark/finance-kr-n-dim-matrix/releases/latest)에, 앞서 낸 버전은 [Releases](https://github.com/GzuPark/finance-kr-n-dim-matrix/releases)에 있습니다. 다른 버전을 설치하려면 URL의 두 곳에 있는 버전을 바꿉니다.

릴리스는 저장소 주인이 정할 때만 합니다. pull request를 합치거나 이슈를 닫는 것은 릴리스가 아닙니다. 그 전에는 `examples/`의 예제로 시험합니다.

1. `engines/rust/package/package.json`의 `version`을 올리고, 위 설치 명령과 [패키지 README](engines/rust/package/README.md)의 설치 명령을 같은 버전으로 고친 커밋을 `main`에 넣습니다. 두 버전이 다르면 `pnpm test`가 실패합니다.
2. 그 커밋에 태그를 달아 push합니다. 아래 명령은 `package.json`의 버전을 읽어 `main`의 맨 위 커밋에 태그를 답니다. 버전을 올린 뒤에 다른 커밋이 `main`에 들어왔으면 `origin/main` 대신 버전을 올린 커밋을 적습니다.

   ```sh
   git fetch origin main
   version=$(node -p "require('./engines/rust/package/package.json').version")
   git tag "rust-v$version" origin/main
   git push origin "rust-v$version"
   ```

3. `.github/workflows/release.yml`이 태그와 버전을 비교하고, `pnpm test`를 돌리고, 묶음을 만들어 GitHub Release에 붙입니다.

Release는 불변으로 설정되어 있습니다. 한 번 낸 묶음과 태그는 바꾸거나 지울 수 없습니다. 고칠 것이 있으면 버전을 올려 다시 냅니다. 자세한 규칙은 [RUST_PACKAGE](docs/architecture/RUST_PACKAGE.md)의 "릴리스"에 있습니다.

### TypeScript 엔진

TypeScript 엔진은 workspace 안에서만 쓰는 비공개 패키지이고, 따로 내지 않습니다.

### 예제

예제는 지금 어디에도 올리지 않습니다. `pnpm --filter <예제> build`가 `examples/<이름>/dist`에 정적 파일을 만들고, 이 폴더를 정적 파일 서버에 올리면 됩니다. Rust 예제는 서버가 `.wasm`을 `application/wasm`으로 보내야 합니다. 자세한 것은 [RUN_EXAMPLES](docs/guide/RUN_EXAMPLES.md)의 "정적 파일로 빌드하기"에 있습니다.

## License

[MIT](LICENSE)

이 라이선스는 이 프로젝트가 만든 코드, 스키마, 문서, 데이터 파일의 구성과 직접 쓴 문장에 적용됩니다. 데이터는 법령, 정부 자료, 증권사 안내에서 사실만 가져와 직접 정리했고, 원문은 저장소에 넣지 않았습니다. 외부 자료에 대한 권리는 발행한 곳에 있습니다. 출처별 이용조건과 출처 표시는 [THIRD_PARTY](docs/data/THIRD_PARTY.md)에 있습니다.

## Disclaimer

본 프로젝트는 대한민국 금융제도 및 투자 관련 정보를 연구하고 시각화하기 위한 목적으로 제공됩니다.
정보의 정확성, 완전성 및 최신성을 보장하지 않으며, 특정 금융상품에 대한 투자 권유를 목적으로 하지 않습니다.
실제 투자 및 세무 관련 의사결정 시 공식 자료를 확인하시기 바랍니다.
