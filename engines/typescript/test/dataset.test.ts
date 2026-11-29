import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createDataset } from '../src/index.ts';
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
