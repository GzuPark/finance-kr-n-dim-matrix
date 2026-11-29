import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import Ajv2020 from 'ajv/dist/2020.js';
import { checkDataset, formatProblem, loadDataset } from '../tools/check-dataset.mjs';

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

const ajv = new Ajv2020({ allErrors: true });
const fits = (schemaPath, document) => {
  const validate = ajv.compile(readJson(schemaPath));
  assert.ok(validate(document), JSON.stringify(validate.errors, null, 2));
};

const dataset = loadDataset(new URL('./contract/', import.meta.url));
const { cases } = readJson('./contract/cases.json');
const rules = new Map(dataset.ruleFiles.flatMap(({ rules: list }) => list).map((rule) => [rule.id, rule]));

const expectedEntries = cases.flatMap(({ id, expected }) => [
  ...(expected.entries ?? []).map((entry) => ({ id, entry })),
  ...(expected.changes ?? []).flatMap((change) =>
    [change.from, change.to]
      .filter(Boolean)
      .map((side) => ({ id, entry: { component: change.component, conditions: change.conditions, ...side } })),
  ),
]);

describe('contract dataset', () => {
  test('every file fits its schema', () => {
    fits('../schemas/taxonomy.schema.json', dataset.taxonomy);
    fits('../schemas/sources.schema.json', dataset.sources);
    const files = readdirSync(new URL('./contract/data/rules/', import.meta.url));
    assert.notEqual(files.length, 0, 'the contract dataset has no rule files');
    for (const file of files) fits('../schemas/rules.schema.json', readJson(`./contract/data/rules/${file}`));
  });

  test('the dataset has no cross-file problems', () => {
    assert.deepEqual(checkDataset(dataset).map(formatProblem), []);
  });
});

describe('contract cases', () => {
  test('the cases file fits its schema', () => {
    fits('../schemas/query-cases.schema.json', readJson('./contract/cases.json'));
  });

  test('case ids are unique', () => {
    const ids = cases.map((item) => item.id);
    assert.deepEqual(ids, [...new Set(ids)]);
  });

  test('every query names members of the contract taxonomy', () => {
    const known = (list) => new Set(dataset.taxonomy[list].map((member) => member.id));
    const [accounts, products, metrics] = [known('accounts'), known('products'), known('metrics')];
    for (const { id, query } of cases) {
      assert.ok(accounts.has(query.account), `${id}: account ${query.account}`);
      assert.ok(metrics.has(query.metric), `${id}: metric ${query.metric}`);
      if (query.product !== undefined) assert.ok(products.has(query.product), `${id}: product ${query.product}`);
    }
  });

  test('every expected entry cites a rule in the contract dataset', () => {
    for (const { id, entry } of expectedEntries) {
      assert.ok(rules.has(entry.rule_id), `${id}: rule ${entry.rule_id}`);
    }
    for (const { id, expected } of cases) {
      if (expected.eligibility_rule !== undefined) {
        assert.ok(rules.has(expected.eligibility_rule), `${id}: rule ${expected.eligibility_rule}`);
      }
    }
  });

  test('every expected entry repeats its rule without change', () => {
    for (const { id, entry } of expectedEntries) {
      const rule = rules.get(entry.rule_id);
      const fromRule = { component: rule.component, conditions: rule.conditions, state: rule.state, value: rule.value };
      const { rule_id: _ruleId, ...fromCase } = entry;
      assert.deepEqual(
        JSON.parse(JSON.stringify(fromCase)),
        JSON.parse(JSON.stringify(fromRule)),
        `${id}: ${entry.rule_id}`,
      );
    }
  });
});
