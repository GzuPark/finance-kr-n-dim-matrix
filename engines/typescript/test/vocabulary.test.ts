import assert from 'node:assert/strict';
import { test } from 'node:test';

import { LEGAL_STATUSES, RATE_BASES, REVIEW_STATUSES, RULE_STATES, SITUATIONS } from '../src/query/rule.ts';
import { FOREIGN_COMPONENTS } from '../src/view/vocabulary.ts';
import { readRealInput } from './support/datasets.ts';
import { readSchema } from './support/schemas.ts';

type Json = Record<string, unknown>;
type RuleSchema = { $defs: { rate: { properties: { base: { enum: string[] } } }; rule: { properties: Record<string, { enum: string[] }>; allOf: { then?: Json; else?: Json }[] } } };

const ruleSchema = async () => ((await readSchema('rules')) as RuleSchema).$defs.rule;

test('엔진이 아는 규칙 상태가 스키마의 상태와 같다', async () => {
  const rule = await ruleSchema();

  assert.deepEqual(new Set(RULE_STATES), new Set(rule.properties['state']?.enum));
});

test('엔진이 아는 규칙 상태가 스키마의 항목별 상태를 모두 아우른다', async () => {
  const rule = await ruleSchema();
  const branch = rule.allOf.find((part) => part.then && part.else);
  const stateEnum = (side: Json | undefined) => ((side?.['properties'] as Record<string, { enum: string[] }>)['state']?.enum ?? []);

  const perMetric = new Set([...stateEnum(branch?.then), ...stateEnum(branch?.else)]);

  assert.deepEqual(new Set(RULE_STATES), perMetric);
});

test('엔진이 아는 법적 상태가 스키마의 법적 상태와 같다', async () => {
  const rule = await ruleSchema();

  assert.deepEqual(new Set(LEGAL_STATUSES), new Set(rule.properties['legal_status']?.enum));
});

test('엔진이 아는 검토 상태가 스키마의 검토 상태와 같다', async () => {
  const rule = await ruleSchema();

  assert.deepEqual(new Set(REVIEW_STATUSES), new Set(rule.properties['review_status']?.enum));
});

test('엔진이 아는 상황이 스키마의 상황과 같다', async () => {
  const rule = await ruleSchema();

  assert.deepEqual(new Set(SITUATIONS), new Set(rule.properties['situation']?.enum));
});

test('엔진이 아는 비율의 기준이 스키마의 기준과 같다', async () => {
  const schema = (await readSchema('rules')) as RuleSchema;

  assert.deepEqual(new Set(RATE_BASES), new Set(schema.$defs.rate.properties.base.enum));
});

test('보기가 외국 세금으로 가리는 세목이 분류에 있다', async () => {
  const { taxonomy } = await readRealInput();
  const ids = new Set((taxonomy as { components: { id: string }[] }).components.map((component) => component.id));

  for (const id of FOREIGN_COMPONENTS) assert.ok(ids.has(id), `${id} is not in data/taxonomy.json`);
});
