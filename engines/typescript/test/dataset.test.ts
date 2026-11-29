import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createDataset, DataError } from '../src/index.ts';
import type { DataProblem, DatasetInput } from '../src/index.ts';
import { readContractInput, readRealInput } from './support/datasets.ts';

test('모든 규칙 파일의 규칙이 하나의 데이터로 합쳐진다', async () => {
  const dataset = createDataset(await readContractInput());

  assert.ok(dataset.rules.has('sample_fee_a1b2'));
  assert.ok(dataset.rules.has('kospi_stt_8c89'));
  assert.equal(dataset.rules.size, 19);
});

type Listed = { readonly id: string };
const ids = (items: readonly Listed[]) => items.map((item) => item.id);

test('data/ 의 실제 데이터가 오류 없이 합쳐지고 개수가 파일과 같다', async () => {
  const input = await readRealInput();
  const taxonomy = input.taxonomy as Record<string, readonly Listed[]>;
  const sources = input.sources as { sources: readonly Listed[] };
  const ruleCount = Object.values(input.rules).reduce<number>((sum, file) => sum + (file as { rules: unknown[] }).rules.length, 0);

  const dataset = createDataset(input);

  assert.equal(dataset.accounts.size, taxonomy.accounts?.length);
  assert.equal(dataset.products.size, taxonomy.products?.length);
  assert.equal(dataset.metrics.size, taxonomy.metrics?.length);
  assert.equal(dataset.components.size, taxonomy.components?.length);
  assert.equal(dataset.sources.size, sources.sources.length);
  assert.equal(dataset.rules.size, ruleCount);
});

test('분류 체계의 항목은 파일에 적힌 순서로 순회된다', async () => {
  const input = await readContractInput();
  const taxonomy = input.taxonomy as Record<string, readonly Listed[]>;

  const dataset = createDataset(input);

  assert.deepEqual([...dataset.accounts.keys()], ids(taxonomy.accounts ?? []));
  assert.deepEqual([...dataset.products.keys()], ids(taxonomy.products ?? []));
  assert.deepEqual([...dataset.metrics.keys()], ids(taxonomy.metrics ?? []));
  assert.deepEqual([...dataset.components.keys()], ids(taxonomy.components ?? []));
});

test('출처는 파일에 적힌 순서로 순회된다', async () => {
  const input = await readContractInput();

  const dataset = createDataset(input);

  assert.deepEqual([...dataset.sources.keys()], ids((input.sources as { sources: Listed[] }).sources));
});

test('규칙은 규칙 ID 의 사전순으로 순회된다', async () => {
  const dataset = createDataset(await readContractInput());

  const keys = [...dataset.rules.keys()];

  assert.deepEqual(keys, [...keys].sort());
});

test('규칙 파일을 넘기는 순서가 달라도 같은 데이터가 나온다', async () => {
  const input = await readContractInput();
  const reversed = Object.fromEntries(Object.entries(input.rules).reverse());

  const first = createDataset(input);
  const second = createDataset({ ...input, rules: reversed });

  assert.deepEqual(second, first);
  assert.deepEqual([...second.rules.keys()], [...first.rules.keys()]);
});

test('같은 입력으로 두 번 만들면 서로 독립이고 값이 같다', async () => {
  const input = await readContractInput();

  const first = createDataset(input);
  const second = createDataset(input);

  assert.notEqual(first.rules, second.rules);
  assert.deepEqual(second, first);
});

test('시험용 데이터와 실제 데이터를 나란히 만들어도 섞이지 않는다', async () => {
  const contract = createDataset(await readContractInput());
  const real = createDataset(await readRealInput());

  assert.ok(contract.rules.has('sample_fee_a1b2'));
  assert.equal(real.rules.has('sample_fee_a1b2'), false);
  assert.ok(contract.rules.size < real.rules.size);
});

function problemsOf(input: DatasetInput): readonly DataProblem[] {
  try {
    createDataset(input);
  } catch (error) {
    assert.ok(error instanceof DataError, 'throws a DataError');
    return error.problems;
  }
  assert.fail('createDataset did not throw');
}

const withRules = (input: DatasetInput, rules: Record<string, unknown>): DatasetInput => ({ ...input, rules });

test('분류 체계의 schema_version 이 1 이 아니면 unsupported_version 으로 알린다', async () => {
  const input = await readContractInput();

  const problems = problemsOf({ ...input, taxonomy: { ...(input.taxonomy as object), schema_version: 2 } });

  assert.equal(problems.length, 1);
  assert.equal(problems[0]?.code, 'unsupported_version');
  assert.deepEqual((problems[0] as { origin: unknown }).origin, { input: 'taxonomy' });
});

test('출처 파일의 schema_version 이 1 이 아니면 unsupported_version 으로 알린다', async () => {
  const input = await readContractInput();

  const problems = problemsOf({ ...input, sources: { ...(input.sources as object), schema_version: 2 } });

  assert.deepEqual(
    problems.map((problem) => problem.code),
    ['unsupported_version'],
  );
  assert.deepEqual((problems[0] as { origin: unknown }).origin, { input: 'sources' });
});

test('규칙 파일 하나의 schema_version 이 1 이 아니면 그 파일의 이름을 달아 알린다', async () => {
  const input = await readContractInput();
  const rules = { ...input.rules, 'sample.json': { ...(input.rules['sample.json'] as object), schema_version: 2 } };

  const problems = problemsOf(withRules(input, rules));

  assert.equal(problems.length, 1);
  assert.equal(problems[0]?.code, 'unsupported_version');
  assert.deepEqual((problems[0] as { origin: unknown }).origin, { input: 'rules', label: 'sample.json' });
});

test('파일이 객체가 아니면 malformed_file 로 알린다', async () => {
  const input = await readContractInput();

  for (const bad of [null, 'text', [], 3]) {
    const problems = problemsOf({ ...input, sources: bad });

    assert.deepEqual(
      problems.map((problem) => problem.code),
      ['malformed_file'],
    );
    assert.deepEqual((problems[0] as { origin: unknown }).origin, { input: 'sources' });
  }
});

test('합칠 때 읽는 목록이 없거나 배열이 아니면 malformed_file 로 키를 알린다', async () => {
  const input = await readContractInput();
  const { products: _removed, ...rest } = input.taxonomy as Record<string, unknown>;

  const missing = problemsOf({ ...input, taxonomy: rest });
  const notArray = problemsOf({ ...input, taxonomy: { ...rest, products: {} } });

  for (const problems of [missing, notArray]) {
    assert.equal(problems.length, 1);
    assert.equal(problems[0]?.code, 'malformed_file');
    assert.equal((problems[0] as { key: string }).key, 'products');
  }
});
