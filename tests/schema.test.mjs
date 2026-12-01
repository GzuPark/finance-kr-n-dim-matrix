import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import Ajv2020 from 'ajv/dist/2020.js';

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

const ajv = new Ajv2020({ allErrors: true });
const validators = {
  taxonomy: ajv.compile(readJson('../schemas/taxonomy.schema.json')),
  sources: ajv.compile(readJson('../schemas/sources.schema.json')),
  rules: ajv.compile(readJson('../schemas/rules.schema.json')),
  cases: ajv.compile(readJson('../schemas/query-cases.schema.json')),
};

const accepts = (kind, document) => {
  const valid = validators[kind](document);
  assert.ok(valid, JSON.stringify(validators[kind].errors, null, 2));
};

const rejects = (kind, document) => {
  assert.equal(validators[kind](document), false, 'the document should not pass');
};

const baseRule = {
  id: 'kospi_stt_ef88',
  accounts: ['general'],
  products: ['kr_stock_kospi'],
  metric: 'sell_transaction_tax',
  state: 'value',
  value: { type: 'rate', rate: '0.0005', base: 'sale_proceeds' },
  event: 'sell',
  effective_from: '2026-01-01',
  effective_to: null,
  date_basis: 'settlement_date',
  legal_status: 'enacted',
  sources: [{ id: 'stt_decree_2025_12', locator: '제5조제1호' }],
  review_status: 'source_checked',
  checked_at: '2026-11-28',
};

const rulesWith = (patch) => ({ schema_version: 1, rules: [{ ...baseRule, ...patch }] });

const rulesWithout = (...keys) => {
  const rule = { ...baseRule };
  for (const key of keys) delete rule[key];
  return { schema_version: 1, rules: [rule] };
};

const baseSource = {
  id: 'stt_act',
  kind: 'law',
  publisher: '국가법령정보센터',
  title: '증권거래세법',
  url: 'https://www.law.go.kr/lsInfoP.do?lsiSeq=239245',
  published_at: '2022-01-06',
  terms_of_use: 'not_protected',
};

const sourcesWith = (patch) => ({ schema_version: 1, sources: [{ ...baseSource, ...patch }] });

const baseTaxonomy = {
  schema_version: 1,
  accounts: [{ id: 'general', name: '일반 위탁계좌' }],
  products: [{ id: 'kr_stock_kospi', name: '국내 주식 (KOSPI)', kind: 'stock', listing: 'kr' }],
  metrics: [{ id: 'sell_transaction_tax', name: '매도 거래세', scope: 'combination' }],
  components: [],
};

describe('collected data', () => {
  test('data/taxonomy.json fits the schema', () => {
    accepts('taxonomy', readJson('../data/taxonomy.json'));
  });

  test('data/sources.json fits the schema', () => {
    accepts('sources', readJson('../data/sources.json'));
  });

  test('every file under data/rules fits the schema', () => {
    const files = readdirSync(new URL('../data/rules/', import.meta.url));
    assert.notEqual(files.length, 0, 'data/rules has no files');
    for (const file of files) accepts('rules', readJson(`../data/rules/${file}`));
  });
});

describe('rule', () => {
  test('the base rule is accepted', () => {
    accepts('rules', rulesWith({}));
  });

  test('a missing id is rejected', () => {
    rejects('rules', rulesWithout('id'));
  });

  test('a misspelled key is rejected', () => {
    rejects('rules', rulesWith({ efective_to: null }));
  });

  test('an id with uppercase letters or hyphens is rejected', () => {
    rejects('rules', rulesWith({ id: 'KOSPI-STT' }));
  });

  test('an id without a four-character suffix is rejected', () => {
    rejects('rules', rulesWith({ id: 'kospi_stt' }));
  });

  test('an id whose suffix is not hexadecimal is rejected', () => {
    rejects('rules', rulesWith({ id: 'kospi_stt_7g3a' }));
  });

  test('an id whose suffix is all digits is rejected, it reads as a year', () => {
    rejects('rules', rulesWith({ id: 'kospi_stt_2026' }));
  });

  test('an id whose suffix has a letter in any position is accepted', () => {
    for (const id of ['kospi_stt_a026', 'kospi_stt_2b26', 'kospi_stt_20c6', 'kospi_stt_202d']) {
      accepts('rules', rulesWith({ id }));
    }
  });

  test('an empty account list is rejected', () => {
    rejects('rules', rulesWith({ accounts: [] }));
  });

  test('an account listed twice is rejected', () => {
    rejects('rules', rulesWith({ accounts: ['general', 'general'] }));
  });

  test('a rule without products is accepted, for account-level metrics', () => {
    accepts('rules', rulesWithout('products'));
  });

  test('a rule without an event is accepted, for metrics that no trade triggers', () => {
    accepts('rules', rulesWithout('event'));
  });

  test('an unknown event is rejected', () => {
    rejects('rules', rulesWith({ event: 'hold' }));
  });

  test('an unknown legal status is rejected', () => {
    rejects('rules', rulesWith({ legal_status: 'in_force' }));
  });

  test('every date that rules are applied by is accepted as a date basis', () => {
    for (const basis of ['settlement_date', 'transfer_date', 'payment_date', 'trade_date', 'enrollment_date', 'termination_date']) {
      accepts('rules', rulesWith({ date_basis: basis }));
    }
  });

  test('an unknown date basis is rejected', () => {
    rejects('rules', rulesWith({ date_basis: 'order_date' }));
  });

  test('a source reference without an id is rejected', () => {
    rejects('rules', rulesWith({ sources: [{ locator: '제5조제1호' }] }));
  });

  test('a missing schema version is rejected', () => {
    rejects('rules', { rules: [baseRule] });
  });
});

describe('rule state and value', () => {
  test('state "value" without a value is rejected', () => {
    rejects('rules', rulesWithout('value'));
  });

  test('a state other than "value" that carries a value is rejected', () => {
    rejects('rules', rulesWith({ state: 'not_applicable' }));
  });

  test('state "exempt" without a value is accepted', () => {
    const document = rulesWithout('value');
    document.rules[0].state = 'exempt';
    accepts('rules', document);
  });

  test('no enrollment requirement is accepted without a value', () => {
    const document = rulesWithout('value');
    Object.assign(document.rules[0], { metric: 'enrollment_requirement', state: 'no_enrollment_requirement' });
    accepts('rules', document);
  });

  test('no enrollment requirement cannot carry a value', () => {
    rejects('rules', rulesWith({ metric: 'enrollment_requirement', state: 'no_enrollment_requirement' }));
  });

  test('no enrollment requirement cannot describe another metric', () => {
    for (const metric of ['sell_transaction_tax', 'eligibility']) {
      const document = rulesWithout('value');
      Object.assign(document.rules[0], { metric, state: 'no_enrollment_requirement' });
      rejects('rules', document);
    }
  });

  test('state "unlimited" without a value is accepted', () => {
    const document = rulesWithout('value');
    document.rules[0].state = 'unlimited';
    accepts('rules', document);
  });

  test('state "unlimited" cannot carry a value', () => {
    rejects('rules', rulesWith({ state: 'unlimited' }));
  });

  test('eligibility cannot be unlimited', () => {
    const document = rulesWithout('value');
    Object.assign(document.rules[0], { metric: 'eligibility', state: 'unlimited' });
    rejects('rules', document);
  });

  test('an unknown state is rejected', () => {
    rejects('rules', rulesWith({ state: 'taxable' }));
  });

  test('a rate written as a number is rejected', () => {
    rejects('rules', rulesWith({ value: { type: 'rate', rate: 0.0005, base: 'sale_proceeds' } }));
  });

  test('a rate written as a percentage is rejected', () => {
    rejects('rules', rulesWith({ value: { type: 'rate', rate: '0.05%', base: 'sale_proceeds' } }));
  });

  test('a negative rate is rejected', () => {
    rejects('rules', rulesWith({ value: { type: 'rate', rate: '-0.0005', base: 'sale_proceeds' } }));
  });

  test('a rate of zero is accepted', () => {
    accepts('rules', rulesWith({ value: { type: 'rate', rate: '0', base: 'sale_proceeds' } }));
  });

  test('a rate with a trailing zero in its fraction is rejected', () => {
    for (const rate of ['0.10', '1.0', '0.0', '0.0050']) {
      rejects('rules', rulesWith({ value: { type: 'rate', rate, base: 'sale_proceeds' } }));
    }
  });

  test('a rate whose fraction ends in a nonzero digit is accepted', () => {
    for (const rate of ['1', '0.1', '0.0005', '0.101']) {
      accepts('rules', rulesWith({ value: { type: 'rate', rate, base: 'sale_proceeds' } }));
    }
  });

  test('every base that tax rules multiply a rate by is accepted', () => {
    const bases = [
      'sale_proceeds',
      'capital_gain',
      'dividend',
      'fund_sale_gain',
      'withheld_income_tax',
      'income_over_allowance',
      'contribution',
      'income_tax_credit',
      'taxable_withdrawal',
      'retirement_income_tax',
      'account_balance',
      'foreign_tax_paid',
      'trade_amount',
    ];
    for (const base of bases) {
      accepts('rules', rulesWith({ value: { type: 'rate', rate: '0.14', base } }));
    }
  });

  test('a base outside the list is rejected', () => {
    rejects('rules', rulesWith({ value: { type: 'rate', rate: '0.14', base: 'profit' } }));
  });

  test('a rate without a base is rejected', () => {
    rejects('rules', rulesWith({ value: { type: 'rate', rate: '0.0005' } }));
  });

  test('an amount in whole won is accepted', () => {
    accepts('rules', rulesWith({ value: { type: 'amount', amount: 20000000, currency: 'KRW' } }));
  });

  test('an amount with a fraction is rejected', () => {
    rejects('rules', rulesWith({ value: { type: 'amount', amount: 1.5, currency: 'KRW' } }));
  });

  test('an amount of zero is accepted', () => {
    accepts('rules', rulesWith({ value: { type: 'amount', amount: 0, currency: 'KRW' } }));
  });

  test('an amount as large as JS holds exactly is accepted', () => {
    accepts('rules', rulesWith({ value: { type: 'amount', amount: Number.MAX_SAFE_INTEGER, currency: 'KRW' } }));
  });

  test('an amount larger than JS holds exactly is rejected', () => {
    rejects('rules', rulesWith({ value: { type: 'amount', amount: Number.MAX_SAFE_INTEGER + 1, currency: 'KRW' } }));
  });

  test('a negative amount is rejected', () => {
    rejects('rules', rulesWith({ value: { type: 'amount', amount: -1, currency: 'KRW' } }));
  });

  test('a period in whole years is accepted', () => {
    accepts('rules', rulesWith({ value: { type: 'duration', years: 3 } }));
  });

  test('a period of zero years is rejected', () => {
    rejects('rules', rulesWith({ value: { type: 'duration', years: 0 } }));
  });

  test('a rule written as a sentence is accepted, for requirements that are not numbers', () => {
    accepts('rules', rulesWith({ value: { type: 'text', text: '19세 이상인 거주자' } }));
  });

  test('an empty sentence is rejected', () => {
    rejects('rules', rulesWith({ value: { type: 'text', text: '' } }));
  });

  test('an unknown value type is rejected', () => {
    rejects('rules', rulesWith({ value: { type: 'bracket' } }));
  });
});

describe('eligibility rule', () => {
  const eligibility = (patch) => {
    const document = rulesWithout('value');
    Object.assign(document.rules[0], { metric: 'eligibility', event: 'buy', ...patch });
    return document;
  };

  test('state "allowed" is accepted', () => {
    accepts('rules', eligibility({ state: 'allowed' }));
  });

  test('a tax state on an eligibility rule is rejected', () => {
    rejects('rules', eligibility({ state: 'exempt' }));
  });

  test('an eligibility state on another metric is rejected', () => {
    const document = rulesWithout('value');
    document.rules[0].state = 'allowed';
    rejects('rules', document);
  });

  test('state "conditional" is rejected, eligibility is a yes or a no', () => {
    rejects('rules', eligibility({ state: 'conditional', conditions: ['투자자 교육 이수'] }));
  });
});

describe('rule situation', () => {
  const conditions = ['가상 조건'];

  test('a situation with conditions is accepted', () => {
    accepts('rules', rulesWith({ situation: 'non_annuity_withdrawal', conditions }));
  });

  test('the over-threshold situation is accepted', () => {
    accepts('rules', rulesWith({ situation: 'pension_over_threshold_separate', conditions }));
  });

  test('a rule without a situation is accepted', () => {
    accepts('rules', rulesWith({ conditions }));
  });

  test('an unknown situation is rejected', () => {
    rejects('rules', rulesWith({ situation: 'early_termination', conditions }));
  });

  test('a situation without conditions is rejected', () => {
    rejects('rules', rulesWith({ situation: 'non_annuity_withdrawal' }));
  });

  test('a situation on a rule whose state is not "value" is rejected', () => {
    const document = rulesWithout('value');
    Object.assign(document.rules[0], { state: 'exempt', situation: 'pension_over_threshold_separate', conditions });
    rejects('rules', document);
  });

  test('a situation on a rule whose value is not a rate is rejected', () => {
    const value = { type: 'amount', amount: 20000000, currency: 'KRW' };
    rejects('rules', rulesWith({ value, situation: 'pension_over_threshold_separate', conditions }));
  });

  test('a situation on an eligibility rule is rejected', () => {
    const document = rulesWithout('value');
    Object.assign(document.rules[0], {
      metric: 'eligibility',
      event: 'buy',
      state: 'ineligible',
      situation: 'non_annuity_withdrawal',
      conditions,
    });
    rejects('rules', document);
  });
});

describe('rule dates', () => {
  test('a date that is not YYYY-MM-DD is rejected', () => {
    rejects('rules', rulesWith({ effective_from: '2026-1-1' }));
  });

  test('a missing end date is rejected, an open end is written as null', () => {
    rejects('rules', rulesWithout('effective_to'));
  });
});

describe('rule review status', () => {
  test('"source_checked" without sources is rejected', () => {
    rejects('rules', rulesWithout('sources'));
  });

  test('"source_checked" with an empty source list is rejected', () => {
    rejects('rules', rulesWith({ sources: [] }));
  });

  test('"source_checked" without a check date is rejected', () => {
    rejects('rules', rulesWithout('checked_at'));
  });

  test('"verified" without sources is rejected', () => {
    const document = rulesWithout('sources');
    document.rules[0].review_status = 'verified';
    rejects('rules', document);
  });

  test('"unverified" without sources or a check date is accepted', () => {
    const document = rulesWithout('sources', 'checked_at');
    document.rules[0].review_status = 'unverified';
    accepts('rules', document);
  });

  test('an unknown review status is rejected', () => {
    rejects('rules', rulesWith({ review_status: 'checked' }));
  });
});

describe('source', () => {
  test('the base source is accepted', () => {
    accepts('sources', sourcesWith({}));
  });

  test('a source without a publication date is accepted, some web pages show none', () => {
    const { published_at: _publishedAt, ...undated } = baseSource;
    accepts('sources', { schema_version: 1, sources: [undated] });
  });

  test('an unknown kind is rejected', () => {
    rejects('sources', sourcesWith({ kind: 'blog' }));
  });

  test('a URL that is not https is rejected', () => {
    rejects('sources', sourcesWith({ url: 'law.go.kr' }));
  });

  test('a misspelled key is rejected', () => {
    rejects('sources', sourcesWith({ licence: 'KOGL-1' }));
  });

  test('a source without terms of use is rejected', () => {
    const { terms_of_use: _termsOfUse, ...withoutTerms } = baseSource;
    rejects('sources', { schema_version: 1, sources: [withoutTerms] });
  });

  test('every way of stating terms of use is accepted', () => {
    for (const terms of ['not_protected', 'kogl_type_1', 'restricted', 'unconfirmed']) {
      accepts('sources', sourcesWith({ terms_of_use: terms }));
    }
  });

  test('terms of use outside the list are rejected', () => {
    rejects('sources', sourcesWith({ terms_of_use: 'free' }));
  });
});

describe('taxonomy', () => {
  test('the base taxonomy is accepted', () => {
    accepts('taxonomy', baseTaxonomy);
  });

  test('a product without a listing market is rejected', () => {
    rejects('taxonomy', {
      ...baseTaxonomy,
      products: [{ id: 'kr_stock_kospi', name: '국내 주식 (KOSPI)', kind: 'stock' }],
    });
  });

  test('a metric with an unknown scope is rejected', () => {
    rejects('taxonomy', {
      ...baseTaxonomy,
      metrics: [{ id: 'sell_transaction_tax', name: '매도 거래세', scope: 'product' }],
    });
  });

  test('a member without a name is rejected', () => {
    rejects('taxonomy', { ...baseTaxonomy, accounts: [{ id: 'general' }] });
  });
});

const cellQuery = {
  type: 'cell',
  date: '2026-06-01',
  account: 'sample_account_a',
  product: 'sample_product',
  metric: 'sample_fee',
};

const cellResult = {
  status: 'resolved',
  entries: [{ rule_id: 'sample_fee_c3d4', state: 'value', value: { type: 'rate', rate: '0.001', base: 'sale_proceeds' } }],
};

const fixedTexts = {
  ineligible: '불가',
  not_applicable: '\u2014',
  exempt: '비과세',
  deferred: '과세이연',
  unlimited: '한도 없음',
  no_enrollment_requirement: '가입 제한 없음',
  allowed: '가능',
  requirement: '요건 있음',
};

const displayQuery = { ...cellQuery, type: 'display' };
const displayResult = { kind: 'rate', text: '0.1%' };

const tableQuery = {
  type: 'display_table',
  date: '2026-06-01',
  cells: [
    { account: 'sample_account_a', product: 'sample_product', metric: 'sample_fee' },
    { account: 'sample_account_a', metric: 'sample_limit' },
  ],
};

const tableResult = {
  cells: [
    { kind: 'rate', text: '0.1%', marks: [1] },
    { kind: 'blank', text: '' },
  ],
  footnotes: ['가상 각주'],
};

const casesWith = (query, expected) => ({
  schema_version: 1,
  cases: [{ id: 'sample_case', description: '가상 사례', query, expected }],
});

describe('cell value case', () => {
  test('a cell case is accepted', () => {
    accepts('cases', casesWith(cellQuery, cellResult));
  });

  test('a display case is accepted', () => {
    accepts('cases', casesWith(displayQuery, displayResult));
  });

  test('a display query that chooses the over-threshold situation is accepted', () => {
    accepts('cases', casesWith({ ...displayQuery, situation: 'pension_over_threshold_separate' }, displayResult));
  });

  test('a display query that chooses a situation the screen does not offer is rejected', () => {
    rejects('cases', casesWith({ ...displayQuery, situation: 'non_annuity_withdrawal' }, displayResult));
  });

  test('a display query with a key outside the cell query is rejected', () => {
    rejects('cases', casesWith({ ...displayQuery, from: '2026-01-01' }, displayResult));
  });

  test('a display result with footnotes and pending is accepted', () => {
    accepts('cases', casesWith(displayQuery, { ...displayResult, footnotes: ['시행되지 않은 안'], pending: true }));
  });

  test('every kind of display result is accepted', () => {
    for (const [kind, text] of Object.entries(fixedTexts)) accepts('cases', casesWith(displayQuery, { kind, text }));
    for (const kind of ['rate', 'amount', 'duration']) accepts('cases', casesWith(displayQuery, { kind, text: '가상' }));
  });

  test('a display result of a fixed-text kind with another text is rejected', () => {
    for (const kind of Object.keys(fixedTexts)) rejects('cases', casesWith(displayQuery, { kind, text: '가상' }));
  });

  test('a display result with the footnote listed twice is rejected', () => {
    rejects('cases', casesWith(displayQuery, { ...displayResult, footnotes: ['가상 각주', '가상 각주'] }));
  });

  test('a pending display result without footnotes is rejected', () => {
    rejects('cases', casesWith(displayQuery, { ...displayResult, pending: true }));
  });

  test('a pending display result whose first footnote is not the proposal notice is rejected', () => {
    rejects('cases', casesWith(displayQuery, { ...displayResult, pending: true, footnotes: ['가상 각주', '시행되지 않은 안'] }));
  });

  test('a pending display result with the proposal notice first and another footnote after it is accepted', () => {
    accepts('cases', casesWith(displayQuery, { ...displayResult, pending: true, footnotes: ['시행되지 않은 안', '가상 각주'] }));
  });

  test('a display result of an unknown kind is rejected', () => {
    rejects('cases', casesWith(displayQuery, { kind: 'range', text: '0.1~0.2%' }));
  });

  test('a display result without text is rejected', () => {
    rejects('cases', casesWith(displayQuery, { kind: 'rate' }));
  });

  test('an empty footnote list is rejected, a result without footnotes leaves the key out', () => {
    rejects('cases', casesWith(displayQuery, { ...displayResult, footnotes: [] }));
  });

  test('an empty footnote is rejected', () => {
    rejects('cases', casesWith(displayQuery, { ...displayResult, footnotes: [''] }));
  });

  test('pending written as false is rejected, a current result leaves the key out', () => {
    rejects('cases', casesWith(displayQuery, { ...displayResult, pending: false }));
  });

  test('a display result with an unknown key is rejected', () => {
    rejects('cases', casesWith(displayQuery, { ...displayResult, marks: [1] }));
  });

  test('a blank result with an empty text is accepted', () => {
    accepts('cases', casesWith(displayQuery, { kind: 'blank', text: '' }));
  });

  test('a blank result with text is rejected', () => {
    rejects('cases', casesWith(displayQuery, { kind: 'blank', text: '—' }));
  });

  test('a blank result with footnotes is rejected', () => {
    rejects('cases', casesWith(displayQuery, { kind: 'blank', text: '', footnotes: ['가상 각주'] }));
  });

  test('a blank result marked pending is rejected', () => {
    rejects('cases', casesWith(displayQuery, { kind: 'blank', text: '', pending: true }));
  });

  test('a display case with a cell result is rejected', () => {
    rejects('cases', casesWith(displayQuery, cellResult));
  });

  test('a cell case with a display result is rejected', () => {
    rejects('cases', casesWith(cellQuery, displayResult));
  });

  test('a diff case with a display result is rejected', () => {
    const { date: _date, ...cell } = cellQuery;
    rejects('cases', casesWith({ ...cell, type: 'diff', from: '2025-06-01', to: '2026-06-01' }, displayResult));
  });
});

describe('cell value table case', () => {
  test('a table case is accepted', () => {
    accepts('cases', casesWith(tableQuery, tableResult));
  });

  test('a table query with a situation and both switches is accepted', () => {
    const query = { ...tableQuery, situation: 'pension_over_threshold_separate', include_pending: true, include_unverified: true };
    accepts('cases', casesWith(query, tableResult));
  });

  test('a table query that chooses a situation the screen does not offer is rejected', () => {
    rejects('cases', casesWith({ ...tableQuery, situation: 'non_annuity_withdrawal' }, tableResult));
  });

  test('a table query without cells is rejected', () => {
    rejects('cases', casesWith({ ...tableQuery, cells: [] }, { cells: [], footnotes: [] }));
  });

  test('a table query that names a cell outside the cell list is rejected', () => {
    rejects('cases', casesWith({ ...tableQuery, account: 'sample_account_a', metric: 'sample_fee' }, tableResult));
  });

  test('a table cell with a key other than account, product and metric is rejected', () => {
    const cells = [{ account: 'sample_account_a', metric: 'sample_limit', date: '2026-06-01' }];
    rejects('cases', casesWith({ ...tableQuery, cells }, { cells: [{ kind: 'blank', text: '' }], footnotes: [] }));
  });

  test('a table cell without a metric is rejected', () => {
    const cells = [{ account: 'sample_account_a' }];
    rejects('cases', casesWith({ ...tableQuery, cells }, { cells: [{ kind: 'blank', text: '' }], footnotes: [] }));
  });

  test('a table result without its footnote list is rejected', () => {
    rejects('cases', casesWith(tableQuery, { cells: tableResult.cells }));
  });

  test('a table result cell that carries footnote sentences is rejected, it carries numbers', () => {
    const cells = [{ kind: 'rate', text: '0.1%', footnotes: ['가상 각주'] }, tableResult.cells[1]];
    rejects('cases', casesWith(tableQuery, { ...tableResult, cells }));
  });

  test('a mark of zero is rejected, numbers start at 1', () => {
    const cells = [{ kind: 'rate', text: '0.1%', marks: [0] }, tableResult.cells[1]];
    rejects('cases', casesWith(tableQuery, { ...tableResult, cells }));
  });

  test('an empty mark list is rejected, a cell without footnotes leaves the key out', () => {
    const cells = [{ kind: 'rate', text: '0.1%', marks: [] }, tableResult.cells[1]];
    rejects('cases', casesWith(tableQuery, { ...tableResult, cells }));
  });

  test('every kind of table cell is accepted with its text', () => {
    for (const [kind, text] of Object.entries(fixedTexts)) accepts('cases', casesWith(tableQuery, { ...tableResult, cells: [{ kind, text }, tableResult.cells[1]] }));
    for (const kind of ['rate', 'amount', 'duration']) accepts('cases', casesWith(tableQuery, { ...tableResult, cells: [{ kind, text: '가상' }, tableResult.cells[1]] }));
  });

  test('a table cell of a fixed-text kind with another text is rejected', () => {
    for (const kind of Object.keys(fixedTexts)) {
      rejects('cases', casesWith(tableQuery, { ...tableResult, cells: [{ kind, text: '가상' }, tableResult.cells[1]] }));
    }
  });

  test('a table result listing one footnote sentence twice is rejected', () => {
    rejects('cases', casesWith(tableQuery, { ...tableResult, footnotes: ['가상 각주', '가상 각주'] }));
  });

  test('a pending table cell is accepted', () => {
    const cells = [{ kind: 'rate', text: '0.1%', pending: true, marks: [1] }, tableResult.cells[1]];
    accepts('cases', casesWith(tableQuery, { ...tableResult, cells }));
  });

  test('a blank table cell with marks is rejected', () => {
    const cells = [tableResult.cells[0], { kind: 'blank', text: '', marks: [1] }];
    rejects('cases', casesWith(tableQuery, { ...tableResult, cells }));
  });

  test('a table case with a display result is rejected', () => {
    rejects('cases', casesWith(tableQuery, displayResult));
  });

  test('a display case with a table result is rejected', () => {
    rejects('cases', casesWith(displayQuery, tableResult));
  });
});
