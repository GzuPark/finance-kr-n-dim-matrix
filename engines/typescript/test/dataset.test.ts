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

test('분류의 항목은 파일에 적힌 순서로 순회된다', async () => {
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

test('같은 입력으로 만든 데이터 하나의 항목을 바꿔도 다른 데이터는 그대로이다', async () => {
  const input = await readContractInput();
  const first = createDataset(input);
  const second = createDataset(input);
  const before = structuredClone(second.accounts.get('general'));

  Object.assign(first.accounts.get('general') ?? {}, { name: 'changed' });

  assert.notEqual(first.accounts.get('general')?.name, second.accounts.get('general')?.name);
  assert.deepEqual(second.accounts.get('general'), before);
});

test('데이터를 만든 뒤 입력을 바꿔도 데이터는 그대로이다', async () => {
  const input = await readContractInput();
  const dataset = createDataset(input);
  const before = structuredClone([...dataset.accounts.values(), ...dataset.sources.values(), ...dataset.rules.values()]);

  const taxonomy = input.taxonomy as { accounts: { name: string }[] };
  const sources = input.sources as { sources: { title: string }[] };
  const file = input.rules['sample.json'] as { rules: { component?: string }[] };
  Object.assign(taxonomy.accounts[0] ?? {}, { name: 'changed' });
  Object.assign(sources.sources[0] ?? {}, { title: 'changed' });
  Object.assign(file.rules[0] ?? {}, { component: 'no_such_component' });

  assert.deepEqual([...dataset.accounts.values(), ...dataset.sources.values(), ...dataset.rules.values()], before);
  for (const rule of dataset.rules.values()) {
    assert.ok(rule.component === undefined || dataset.components.has(rule.component));
  }
});

test('고정된 데이터와 실제 데이터를 나란히 만들어도 섞이지 않는다', async () => {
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

test('분류의 schema_version 이 1 이 아니면 unsupported_version 으로 알린다', async () => {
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

const dupOf = (problems: readonly DataProblem[]) =>
  problems.filter((problem): problem is Extract<DataProblem, { code: 'duplicate_id' }> => problem.code === 'duplicate_id');

test('분류 목록 안에서 ID 가 겹치면 duplicate_id 로 알린다', async () => {
  const input = await readContractInput();
  const taxonomy = input.taxonomy as { accounts: { id: string }[] };

  const problems = problemsOf({ ...input, taxonomy: { ...taxonomy, accounts: [...taxonomy.accounts, taxonomy.accounts[0]] } });

  assert.deepEqual(
    dupOf(problems).map(({ kind, id, origins }) => ({ kind, id, origins })),
    [{ kind: 'account', id: 'general', origins: [{ input: 'taxonomy' }, { input: 'taxonomy' }] }],
  );
});

test('출처 목록 안에서 ID 가 겹치면 duplicate_id 로 알린다', async () => {
  const input = await readContractInput();
  const sources = input.sources as { sources: { id: string }[] };

  const problems = problemsOf({ ...input, sources: { ...sources, sources: [...sources.sources, sources.sources[1]] } });

  assert.deepEqual(
    dupOf(problems).map(({ kind, id }) => ({ kind, id })),
    [{ kind: 'source', id: 'stt_decree_2025_12' }],
  );
});

test('규칙 ID 가 두 파일에 있으면 그 파일을 모두 이름으로 알린다', async () => {
  const input = await readContractInput();
  const rules = { ...input.rules, 'copy.json': input.rules['transaction-tax.json'] };

  const problems = dupOf(problemsOf(withRules(input, rules)));

  assert.equal(problems.length, 6);
  const first = problems.find((problem) => problem.id === 'kospi_stt_8c89');
  assert.deepEqual(first?.origins, [
    { input: 'rules', label: 'copy.json' },
    { input: 'rules', label: 'transaction-tax.json' },
  ]);
});

test('분류에 없는 세목을 쓴 규칙은 unknown_component 로 알린다', async () => {
  const input = await readContractInput();
  const file = input.rules['transaction-tax.json'] as { rules: { id: string; component?: string }[] };
  const changed = { ...file, rules: file.rules.map((rule) => (rule.id === 'kospi_stt_8c89' ? { ...rule, component: 'no_such_component' } : rule)) };

  const problems = problemsOf(withRules(input, { ...input.rules, 'transaction-tax.json': changed }));

  assert.deepEqual(problems, [
    {
      code: 'unknown_component',
      origin: { input: 'rules', label: 'transaction-tax.json' },
      rule: 'kospi_stt_8c89',
      component: 'no_such_component',
      message: problems[0]?.message,
    },
  ]);
});

test('세목이 문자열이 아닌 규칙도 unknown_component 로 알린다', async () => {
  const input = await readContractInput();
  const file = JSON.parse('{"schema_version":1,"rules":[{"id":"r1","component":{"toString":null}}]}');

  const problems = problemsOf(withRules(input, { 'odd.json': file }));

  assert.equal(problems.length, 1);
  assert.equal(problems[0]?.code, 'unknown_component');
});

test('여러 파일의 문제를 DataError 하나에 모두 담는다', async () => {
  const input = await readContractInput();
  const rules = {
    ...input.rules,
    'sample.json': { ...(input.rules['sample.json'] as object), schema_version: 2 },
    'copy.json': input.rules['transaction-tax.json'],
  };

  const problems = problemsOf({ ...input, sources: null, rules });

  const codes = new Set(problems.map((problem) => problem.code));
  assert.deepEqual(codes, new Set(['malformed_file', 'unsupported_version', 'duplicate_id']));
});

test('걸러진 파일 때문에 다른 문제가 따라 생기지 않는다', async () => {
  const input = await readContractInput();

  const withoutTaxonomy = problemsOf({ ...input, taxonomy: null });
  const withoutRuleFile = problemsOf(
    withRules(input, { ...input.rules, 'sample.json': { schema_version: 1 }, 'copy.json': input.rules['transaction-tax.json'] }),
  );

  assert.deepEqual(
    withoutTaxonomy.map((problem) => problem.code),
    ['malformed_file'],
  );
  assert.deepEqual(
    withoutRuleFile.map((problem) => `${problem.code}`).sort(),
    ['duplicate_id', 'duplicate_id', 'duplicate_id', 'duplicate_id', 'duplicate_id', 'duplicate_id', 'malformed_file'],
  );
});

type ItemProblem = Extract<DataProblem, { code: 'malformed_file' }>;
const malformedOf = (problems: readonly DataProblem[]): ItemProblem[] =>
  problems.filter((problem): problem is ItemProblem => problem.code === 'malformed_file');

test('목록의 항목이 객체가 아니거나 문자열 id 가 없으면 malformed_file 로 파일, 키, 위치를 알린다', async () => {
  const input = await readContractInput();
  const taxonomy = input.taxonomy as { accounts: unknown[] };
  const sources = input.sources as { sources: unknown[] };
  const file = input.rules['sample.json'] as { rules: unknown[] };

  for (const bad of [null, 3, 'text', [], {}, { id: 7 }, { name: 'no id' }]) {
    const inTaxonomy = problemsOf({ ...input, taxonomy: { ...taxonomy, accounts: [taxonomy.accounts[0], bad] } });
    const inSources = problemsOf({ ...input, sources: { ...sources, sources: [bad, ...sources.sources] } });
    const inRules = problemsOf(withRules(input, { ...input.rules, 'sample.json': { ...file, rules: [...file.rules, bad] } }));

    assert.deepEqual(
      [inTaxonomy, inSources, inRules].map((problems) => malformedOf(problems).map(({ origin, key, index }) => ({ origin, key, index }))),
      [
        [{ origin: { input: 'taxonomy' }, key: 'accounts', index: 1 }],
        [{ origin: { input: 'sources' }, key: 'sources', index: 0 }],
        [{ origin: { input: 'rules', label: 'sample.json' }, key: 'rules', index: file.rules.length }],
      ],
    );
  }
});

test('항목이 잘못된 파일은 겹침 검사에 아무것도 내지 않는다', async () => {
  const input = await readContractInput();
  const file = input.rules['transaction-tax.json'] as { rules: unknown[] };
  const rules = { ...input.rules, 'transaction-tax.json': { ...file, rules: [...file.rules, null] }, 'copy.json': input.rules['transaction-tax.json'] };

  const problems = problemsOf(withRules(input, rules));

  assert.deepEqual(
    problems.map((problem) => problem.code),
    ['malformed_file'],
  );
});

test('잘못된 항목 때문에 던지는 것은 TypeError 가 아니라 DataError 이다', async () => {
  const input = await readContractInput();

  assert.throws(
    () => createDataset({ ...input, rules: { 'a.json': { schema_version: 1, rules: [null] } } }),
    (error) => error instanceof DataError,
  );
});

test('규칙이 아주 많은 파일 하나도 합칠 수 있다', async () => {
  const input = await readContractInput();
  const template = (input.rules['sample.json'] as { rules: { id: string }[] }).rules[0];
  const rules = Array.from({ length: 130_000 }, (_, n) => ({ ...template, id: `generated_${String(n).padStart(6, '0')}` }));

  const dataset = createDataset(withRules(input, { 'big.json': { schema_version: 1, rules } }));

  assert.equal(dataset.rules.size, 130_000);
});

test('규칙 파일을 넘기는 순서가 달라도 문제 목록이 같다', async () => {
  const input = await readContractInput();
  const file = input.rules['transaction-tax.json'];
  const forward = { 'a.json': file, 'b.json': file, 'c.json': file };
  const backward = { 'c.json': file, 'b.json': file, 'a.json': file };

  const first = problemsOf(withRules(input, forward));
  const second = problemsOf(withRules(input, backward));

  assert.deepEqual(second, first);
  assert.deepEqual(dupOf(first)[0]?.origins, [
    { input: 'rules', label: 'a.json' },
    { input: 'rules', label: 'b.json' },
    { input: 'rules', label: 'c.json' },
  ]);
});

test('문제 없이는 DataError 를 만들 수 없다', () => {
  const problem: DataProblem = { code: 'malformed_file', origin: { input: 'sources' }, message: 'x' };

  // @ts-expect-error problems is a non-empty tuple
  const empty = new DataError([]);

  assert.deepEqual(new DataError([problem]).problems, [problem]);
  assert.ok(empty instanceof DataError);
});

test('상품, 항목, 세목의 ID 가 겹쳐도 각자의 종류로 알린다', async () => {
  const input = await readContractInput();
  const taxonomy = input.taxonomy as Record<'products' | 'metrics' | 'components', { id: string }[]>;

  const kinds = (['products', 'metrics', 'components'] as const).map((key) => {
    const list = taxonomy[key];
    const problems = problemsOf({ ...input, taxonomy: { ...taxonomy, [key]: [...list, list[0]] } });
    return dupOf(problems).map(({ kind, id }) => ({ kind, id }));
  });

  assert.deepEqual(kinds, [
    [{ kind: 'product', id: taxonomy.products[0]?.id }],
    [{ kind: 'metric', id: taxonomy.metrics[0]?.id }],
    [{ kind: 'component', id: taxonomy.components[0]?.id }],
  ]);
});

test('문제의 설명에 규칙 파일의 이름이 들어 있다', async () => {
  const input = await readContractInput();
  const file = input.rules['transaction-tax.json'];

  const version = problemsOf(withRules(input, { 'old.json': { schema_version: 2 } }));
  const malformed = problemsOf(withRules(input, { 'bad.json': { schema_version: 1 } }));
  const duplicate = dupOf(problemsOf(withRules(input, { 'x.json': file, 'y.json': file })));

  assert.match(version[0]?.message ?? '', /old\.json/);
  assert.match(malformed[0]?.message ?? '', /bad\.json/);
  assert.match(duplicate[0]?.message ?? '', /x\.json.*y\.json/);
});

test('읽는 목록이 둘 없는 파일은 둘 다 알린다', async () => {
  const input = await readContractInput();
  const { products: _products, metrics: _metrics, ...rest } = input.taxonomy as Record<string, unknown>;

  const problems = problemsOf({ ...input, taxonomy: rest });

  assert.deepEqual(
    malformedOf(problems).map((problem) => problem.key),
    ['products', 'metrics'],
  );
});

test('schema_version 이 1 이 아닌 파일은 목록이 없어도 버전 문제만 알린다', async () => {
  const input = await readContractInput();

  const problems = problemsOf({ ...input, taxonomy: { schema_version: 2 } });

  assert.deepEqual(
    problems.map((problem) => problem.code),
    ['unsupported_version'],
  );
});

test('계좌는 ID 순서와 다르게 적힌 분류 파일의 순서로 순회된다', async () => {
  const input = await readContractInput();
  const taxonomy = input.taxonomy as { accounts: { id: string }[] };
  const reversed = [...taxonomy.accounts].reverse();

  const dataset = createDataset({ ...input, taxonomy: { ...taxonomy, accounts: reversed } });

  assert.deepEqual([...dataset.accounts.keys()], ids(reversed));
  assert.notDeepEqual(ids(reversed), [...ids(reversed)].sort());
});

test('DataError 의 이름은 DataError 이다', async () => {
  const input = await readContractInput();

  assert.equal(
    (() => {
      try {
        createDataset({ ...input, sources: null });
      } catch (error) {
        return (error as Error).name;
      }
    })(),
    'DataError',
  );
});
