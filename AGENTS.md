# AGENTS.md

## Project

This repository builds an engine for exploring Korean investment rules (accounts, products, taxes, fees, and year-by-year changes) as a 3D matrix.

## Initial plan

- Build the same engine two ways. One uses TypeScript and Three.js. The other uses Rust and WebAssembly.
- The two engines do not depend on each other. Build each one separately.
- Provide an example that uses each engine.
- Target web browsers only.

Data is stored as JSON under `data/`. The data files are the source of truth, so do not repeat their values in documents. See `docs/data/STORAGE.md`.

The repository layout is decided. See [Repository layout](#repository-layout). The modules and tooling of the TypeScript engine are decided. See [TypeScript engine](#typescript-engine). The modules and tooling of the Rust engine are not decided yet. Decide them in an issue when they are needed.

## Repository layout

```text
engines/
  typescript/   TypeScript engine. Draws with Three.js
  rust/         Rust engine. Builds to WebAssembly
examples/
  typescript/   Example that uses only the TypeScript engine
  rust/         Example that uses only the Rust engine
data/           Rules, taxonomy, and sources
schemas/        Formats of the data and of the contract cases
tests/          Dataset checks and the contract cases for both engines
tools/          Dataset check tool
docs/           Documents
```

Only `engines/typescript` exists. Create each of the other directories under `engines/` and `examples/` in the issue that first adds that package. Do not create empty directories.

- An engine reads data that the caller gives it, runs queries, draws the 3D view on a canvas, and provides an API that changes the date, the slice, the included accounts, and the selection.
- An example reads `data/`, gives it to one engine, and provides the controls and the HTML table.
- The root package contains the dataset checks, the schemas, and the contract cases.

Dependency rules:

- The two engines do not depend on each other. They do not share code, build output, or tool configuration.
- An example depends on one engine, the engine of the same language. It uses only the public API of that engine. It does not import files from inside the engine directory by relative path.
- An engine does not depend on an example.
- Engine source code does not contain paths under `data/` or the IDs of accounts and products. It reads the taxonomy from the data that it receives. The values that `docs/data/QUERY.md` names, such as the `eligibility` metric, are the exception.
- An engine does not read files and does not validate data against the schemas. The caller reads the files. The engine tests read `tests/contract/` and `data/` from the repository root.
- Do not commit copies of `data/`, `schemas/`, or `tests/contract/` inside a package.
- Only the engines implement the query rules. An example does not implement them again.

The reasons, the package names, and the rejected alternatives are in `docs/architecture/REPOSITORY.md`.

## TypeScript engine

The engine has four modules under `engines/typescript/src/` and one public entry file.

| Module | Responsibility | Can import | Can use |
|---|---|---|---|
| `query/` | Merges the data that the caller gives. Runs the cell query, the diff, and the slice and grid queries | nothing | nothing |
| `view/` | Calculates which cell to draw, where, and in which form, from the query results and the engine state | `query` | nothing |
| `renderer/` | Draws the view model with Three.js. Owns the camera, the motion, and the hit test | `view` | `three` |
| `engine/` | Holds the state, connects the three modules, and provides the API and the events | `query`, `view`, `renderer` | nothing |
| `index.ts` | Exports the public API again | all modules | nothing |

Each module has an `index.ts` that is its only door. Another module, and `src/index.ts`, import a module only through that module's `index.ts`. Files inside one module import each other freely.

Only `src/query/` and `src/index.ts` exist so far. Create each other module directory in the issue that first needs it.

- Put new code in the module whose responsibility matches. Do not add a module directory that is not in the table.
- The table in `engines/typescript/test/support/boundaries.ts` is the source of truth. To add a module or change a rule, change that file, this table, and `docs/architecture/TYPESCRIPT_ENGINE.md` together.
- The engine receives data as parsed JSON through `createMatrix` and throws one `DataError` that lists every problem. Callers then ask the `Matrix` (`cell`, `rule`, `source`, `taxonomy`). The stored form is not public, and a mistake in a query's arguments throws a `QueryError`. The engine does not read files or check the schemas. See `docs/architecture/TYPESCRIPT_ENGINE.md`.
- Only `.ts` files live under `src/`, and the only file directly under `src/` is `index.ts`. Every other file is in a module folder from the table.
- Source code under `src/` does not import Node APIs, files outside `src/`, or the public entry file from inside a module. `tsconfig.json` has no Node types, so `require`, `process`, `Buffer`, and `node:` imports fail the type check.
- A dynamic `import()` needs a literal path. The tests read imports with `oxc-parser` and cannot resolve a path that the code builds.
- `query` and `view` do not use the DOM. Test them without a canvas.
- Node runs the `.ts` files directly. Use only syntax that Node can erase: no `enum`, no `namespace`, no parameter properties. Write the `.ts` extension in relative imports.
- Keep `renderer` thin. Put calculations in `view` so that tests can check them.

The reasons, the data flow, the engine state, and the API direction are in `docs/architecture/TYPESCRIPT_ENGINE.md`.

## Working rules

- Work from GitHub issues. Use one branch for each issue.
- Write each issue in enough detail that someone can act on it without asking what it means.
- Group related issues as sub-issues of one parent issue. When an issue cannot start until another is done, set that as a "blocked by" relationship on GitHub. Do not record prerequisites only in the issue body.
- Do not start an issue while an issue that blocks it is still open.
- Issue comments are the decision record. After you commit, leave a comment on the issue with the result: what was done, what differs from the plan or the issue, and why.
- Before you commit, comment only for a major change of direction or a critical problem. Do not comment on work in progress.
- Do each task in its own git worktree. Do not work in the main checkout.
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

Run the tests with `pnpm test`. Install dependencies with `pnpm install`.

`pnpm test` at the repository root is the whole suite. It runs the dataset checks and then the tests of each package in the pnpm workspace. When a package is added, connect its tests to that command in the same issue, and add the commands for that package to this section.

To run only the TypeScript engine tests, run `pnpm --filter matrix-engine-typescript test`. That command checks `src/` and `test/` with `tsc` (two projects) and then runs the files that match `test/**/*.test.ts`.

Both engines must return the results in `tests/contract/cases.json` when they query the fixed dataset in `tests/contract/data/`. The query rules are in `docs/data/QUERY.md`. Write expected results by hand from those rules. Do not paste engine output into the cases file.

`pnpm test` also checks every file under `data/` against the schemas and the cross-file rules in `tools/check-dataset.mjs`. GitHub Actions runs the same command on every pull request.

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
