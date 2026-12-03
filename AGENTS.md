# AGENTS.md

## Project

This repository builds an engine for exploring Korean investment rules (accounts, products, taxes, fees, and year-by-year changes) as a 3D matrix.

- The same engine exists twice: `engines/typescript` uses TypeScript and Three.js, and `engines/rust` uses Rust and WebAssembly.
- The two engines do not depend on each other. Change each one separately.
- Each engine has an example page under `examples/`. Run them as `docs/guide/RUN_EXAMPLES.md` describes.
- Target web browsers only.

Data is stored as JSON under `data/`. The data files are the source of truth, so do not repeat their values in documents. See `docs/data/STORAGE.md`.

## Architecture

The structure is in the documents under `docs/architecture/`. This file does not repeat it.

- Read `docs/architecture/REPOSITORY.md` before you add or move a package, or change what a package depends on.
- Read `docs/architecture/TYPESCRIPT_ENGINE.md` before you change code under `engines/typescript`.
- Read `docs/architecture/RUST_ENGINE.md` before you change code under `engines/rust`.
- `pnpm test` checks the dependency rules and the module rules of those documents. When a check fails, fix the code. Do not weaken the check.
- When a decision in those documents changes, change the document in the same issue.

## Working rules

- Work from GitHub issues. Use one branch for each issue.
- Write each issue in enough detail that someone can act on it without asking what it means.
- Group related issues as sub-issues of one parent issue. When an issue cannot start until another is done, set that as a "blocked by" relationship on GitHub. Do not record prerequisites only in the issue body.
- Do not start an issue while an issue that blocks it is still open.
- Issue comments are the decision record. After you commit, leave a comment on the issue with the result: what was done, what differs from the plan or the issue, and why.
- Before you commit, comment only for a major change of direction or a critical problem. Do not comment on work in progress.
- Do each task in its own git worktree. Do not work in the main checkout.
- Create each worktree under `.worktree/` at the repository root. Name its folder after the branch, with `/` replaced by `-`. For example, `git worktree add .worktree/doc-1-initial-docs -b doc/1-initial-docs origin/main`. Git ignores `.worktree/`.
- Keep changes small. Do not create structure or files that were not requested.
- Put documents under `docs/`, in a subdirectory for each purpose, such as `docs/plan/`. Write document file names in uppercase, such as `DATA_COLLECTION.md`.
- Do not state unverified financial figures as facts. Never commit personal account data, personal tax data, or credentials.

## Development

Use test-driven development for all code, schemas, and data checks.

- Write a failing test first. Run it and confirm that it fails for the reason you expect.
- Write the smallest change that makes the test pass.
- Refactor only while every test passes.
- Do not write production code that no failing test requires.
- Test behavior that a user of the code can observe. Do not test internals.
- Give each test one behavior, and name the test after that behavior.
- Do not weaken or delete a test to make it pass.
- Run the whole suite before every commit. Do not commit while a test fails.

Changes that touch only documents do not need tests.

Run the tests with `pnpm test`. Install dependencies with `pnpm install`. `pnpm run build:rust` builds only the Rust package that `examples/rust` uses.

`pnpm test` at the repository root is the whole suite. When a package is added, connect its tests to that command in the same issue. The command for one package is in the architecture document of that package.

Both engines must return the results in `tests/contract/cases.json` when they query the fixed dataset in `tests/contract/data/`. The query rules are in `docs/data/QUERY.md`. Write expected results by hand from those rules. Do not paste engine output into the cases file.

`pnpm test` also checks every file under `data/` against the schemas and the cross-file rules in `tools/check-dataset.mjs`. GitHub Actions runs the same command on every pull request.

## Release

- Release only when the repository owner says so. Merging a pull request or closing an issue is not a release. Until then, test with the examples under `examples/`.
- Only the Rust engine is released, as the package `@gzupark/matrix-engine-rust` attached to a GitHub Release. The TypeScript engine is a private workspace package and is not released.
- To release, commit a new `version` in `engines/rust/package/package.json`, and the same version in the install commands of `README.md` and `engines/rust/package/README.md`, to `main`, then push the tag `rust-v<version>` on that commit. `.github/workflows/release.yml` checks the tag against the version, runs `pnpm test`, and attaches the tarball. The rules are in "릴리스" of `docs/architecture/RUST_PACKAGE.md`.
- Releases are immutable. Never move, delete, or re-push a tag, and never replace a released tarball. To fix a release, bump the version and release again.
- The examples are not deployed anywhere. `pnpm --filter <example> build` writes a static site to `examples/<name>/dist`.

## Commit messages

Format: `<type>: <short description>`

- Write the type in English: `doc`, `feat`, `fix`, `test`, `refactor`, `chore`.
- Write the description in Korean. English technical terms are fine.
- Keep the description a short phrase. Do not write a full sentence, and do not end with a period.
- When more detail is needed, add an unordered list in the body. Keep each item a short phrase too.
- Do not add a `Co-Authored-By` trailer or any other attribution line.

```text
feat: Three.js 엔진 기본 구조 추가

- instanced cell 렌더링
- orbit 카메라 조작
```

## Branch names

Format: `<type>/<issue-number>-<short-description>`

- Use the same types as commit messages.
- Write the description in lowercase English, with words joined by hyphens.

```text
feat/2-threejs-engine
doc/1-initial-docs
```
