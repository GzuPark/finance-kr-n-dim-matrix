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

const known = (list) => new Set(dataset.taxonomy[list].map((member) => member.id));
const [accounts, products, metrics] = [known('accounts'), known('products'), known('metrics')];

const unknownMembers = (query) =>
  (query.type === 'display_table' ? query.cells : [query]).flatMap((cell) => [
    ...(accounts.has(cell.account) ? [] : [`account ${cell.account}`]),
    ...(cell.product === undefined || products.has(cell.product) ? [] : [`product ${cell.product}`]),
    ...(metrics.has(cell.metric) ? [] : [`metric ${cell.metric}`]),
  ]);

function tableProblems(query, { cells, footnotes }) {
  const problems = [];
  if (cells.length !== query.cells.length) problems.push(`${cells.length} results for ${query.cells.length} cells`);
  const firstSeen = [];
  for (const [index, { marks = [] }] of cells.entries()) {
    for (const [position, mark] of marks.entries()) {
      if (marks.indexOf(mark) !== position) problems.push(`cells[${index}]: mark ${mark} is listed twice`);
      if (mark > footnotes.length) problems.push(`cells[${index}]: mark ${mark} has no footnote`);
      if (!firstSeen.includes(mark)) firstSeen.push(mark);
    }
  }
  for (const [index, footnote] of footnotes.entries()) {
    const number = index + 1;
    if (footnotes.indexOf(footnote) !== index) problems.push(`footnote ${number} repeats footnote ${footnotes.indexOf(footnote) + 1}`);
    if (!firstSeen.includes(number)) problems.push(`footnote ${number} is not marked`);
  }
  if (firstSeen.some((mark, index) => mark !== index + 1)) {
    problems.push(`numbers first appear as ${firstSeen.join(', ')} and not in order`);
  }
  return problems;
}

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
    for (const { id, query } of cases) assert.deepEqual(unknownMembers(query), [], id);
  });

  test('a query that names a member outside the contract taxonomy is reported', () => {
    const query = { type: 'cell', date: '2026-06-01', account: 'no_account', product: 'no_product', metric: 'no_metric' };
    assert.deepEqual(unknownMembers(query), ['account no_account', 'product no_product', 'metric no_metric']);
  });

  test('a table query that names a member outside the contract taxonomy in any cell is reported', () => {
    const cells = [
      { account: 'sample_account_a', product: 'sample_product', metric: 'sample_fee' },
      { account: 'no_account', metric: 'sample_limit' },
    ];
    assert.deepEqual(unknownMembers({ type: 'display_table', date: '2026-06-01', cells }), ['account no_account']);
  });

  test('every table case has one result per cell and marks that match its footnotes', () => {
    for (const { id, query, expected } of cases) {
      if (query.type === 'display_table') assert.deepEqual(tableProblems(query, expected), [], id);
    }
  });

  describe('table result checks', () => {
    const query = {
      type: 'display_table',
      date: '2026-06-01',
      cells: [
        { account: 'sample_account_a', product: 'sample_product', metric: 'sample_fee' },
        { account: 'sample_account_a', metric: 'sample_limit' },
      ],
    };
    const cell = (marks) => ({ kind: 'rate', text: '0.1%', ...(marks && { marks }) });

    test('a table result that matches its query has no problems', () => {
      assert.deepEqual(tableProblems(query, { cells: [cell([1]), cell([2, 1])], footnotes: ['가', '나'] }), []);
    });

    test('a table result with a cell count other than the query is reported', () => {
      assert.deepEqual(tableProblems(query, { cells: [cell()], footnotes: [] }), ['1 results for 2 cells']);
    });

    test('a mark without a footnote is reported', () => {
      assert.deepEqual(tableProblems(query, { cells: [cell([1]), cell([2])], footnotes: ['가'] }), [
        'cells[1]: mark 2 has no footnote',
      ]);
    });

    test('a footnote that no cell marks is reported', () => {
      assert.deepEqual(tableProblems(query, { cells: [cell([1]), cell()], footnotes: ['가', '나'] }), [
        'footnote 2 is not marked',
      ]);
    });

    test('a mark listed twice in one cell is reported', () => {
      assert.deepEqual(tableProblems(query, { cells: [cell([1, 1]), cell()], footnotes: ['가'] }), [
        'cells[0]: mark 1 is listed twice',
      ]);
    });

    test('a footnote written twice is reported, the same sentence shares one number', () => {
      assert.deepEqual(tableProblems(query, { cells: [cell([1]), cell([2])], footnotes: ['가', '가'] }), [
        'footnote 2 repeats footnote 1',
      ]);
    });

    test('numbers that do not first appear in reading order are reported', () => {
      assert.deepEqual(tableProblems(query, { cells: [cell([2]), cell([1])], footnotes: ['가', '나'] }), [
        'numbers first appear as 2, 1 and not in order',
      ]);
    });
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
