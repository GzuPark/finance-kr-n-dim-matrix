import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { checkDataset, formatProblem, loadDataset } from '../tools/check-dataset.mjs';

const taxonomy = {
  schema_version: 1,
  accounts: [
    { id: 'general', name: '일반 위탁계좌' },
    { id: 'isa_brokerage', name: '중개형 ISA' },
  ],
  products: [
    { id: 'kr_stock_kospi', name: '국내 주식 (KOSPI)', kind: 'stock', listing: 'kr' },
    { id: 'us_stock', name: '미국 주식', kind: 'stock', listing: 'us' },
  ],
  metrics: [
    { id: 'eligibility', name: '거래 가능 여부', scope: 'combination' },
    { id: 'sell_transaction_tax', name: '매도 거래세', scope: 'combination' },
    { id: 'contribution_limit', name: '납입 한도', scope: 'account' },
  ],
  components: [
    { id: 'securities_transaction_tax', name: '증권거래세' },
    { id: 'rural_special_tax', name: '농어촌특별세' },
  ],
};

const lawSource = {
  id: 'stt_decree',
  kind: 'law',
  publisher: '국가법령정보센터',
  title: '증권거래세법 시행령',
  url: 'https://www.law.go.kr/',
  published_at: '2025-12-31',
  checked_at: '2026-11-28',
};

const brokerNotice = {
  id: 'broker_notice',
  kind: 'disclosure',
  publisher: '증권사',
  title: '수수료 공지',
  url: 'https://example.com/',
  published_at: '2025-12-31',
  checked_at: '2026-11-28',
};

const baseRule = {
  id: 'kospi_stt_ef88',
  accounts: ['general'],
  products: ['kr_stock_kospi'],
  metric: 'sell_transaction_tax',
  component: 'securities_transaction_tax',
  state: 'value',
  value: { type: 'rate', rate: '0.0005', base: 'sale_proceeds' },
  event: 'sell',
  effective_from: '2026-01-01',
  effective_to: null,
  date_basis: 'settlement_date',
  legal_status: 'enacted',
  sources: [{ id: 'stt_decree', locator: '제5조제1호' }],
  review_status: 'source_checked',
  checked_at: '2026-11-28',
};

const rule = (patch = {}) => ({ ...baseRule, ...patch });

const without = (source, ...keys) => {
  const copy = { ...source };
  for (const key of keys) delete copy[key];
  return copy;
};

const dataset = (rules, overrides = {}) => ({
  taxonomy,
  sources: { schema_version: 1, sources: [lawSource, brokerNotice] },
  ruleFiles: [{ file: 'data/rules/sample.json', rules }],
  ...overrides,
});

const found = (data) => checkDataset(data).map((problem) => problem.check);

const eligibilityRule = (patch = {}) =>
  without(
    rule({ id: 'us_stock_eligibility_a176', metric: 'eligibility', products: ['us_stock'], event: 'buy', ...patch }),
    'value',
    'component',
  );

describe('dataset', () => {
  test('a consistent dataset has no problems', () => {
    assert.deepEqual(checkDataset(dataset([rule()])), []);
  });

  test('the collected data under data/ has no problems', () => {
    const problems = checkDataset(loadDataset(new URL('../', import.meta.url)));
    assert.deepEqual(problems.map(formatProblem), []);
  });

  test('a problem names the file, the rule, and the reason', () => {
    const [problem] = checkDataset(dataset([rule({ accounts: ['pension'] })]));
    assert.equal(
      formatProblem(problem),
      'data/rules/sample.json: kospi_stt_ef88: account "pension" is not in the taxonomy',
    );
  });
});

describe('references', () => {
  test('an account that is not in the taxonomy is reported', () => {
    assert.deepEqual(found(dataset([rule({ accounts: ['pension'] })])), ['unknown_account']);
  });

  test('a product that is not in the taxonomy is reported', () => {
    assert.deepEqual(found(dataset([rule({ products: ['kr_bond'] })])), ['unknown_product']);
  });

  test('a metric that is not in the taxonomy is reported', () => {
    assert.deepEqual(found(dataset([rule({ metric: 'buy_tax' })])), ['unknown_metric']);
  });

  test('a component that is not in the taxonomy is reported', () => {
    assert.deepEqual(found(dataset([rule({ component: 'stamp_duty' })])), ['unknown_component']);
  });

  test('a source that is not in the source list is reported', () => {
    assert.deepEqual(found(dataset([rule({ sources: [{ id: 'missing_act' }] })])), [
      'unknown_source',
      'law_source_required',
    ]);
  });
});

describe('unique ids', () => {
  test('a rule id used in two files is reported', () => {
    const data = dataset([rule()], {
      ruleFiles: [
        { file: 'data/rules/a.json', rules: [rule()] },
        { file: 'data/rules/b.json', rules: [rule({ products: ['us_stock'] })] },
      ],
    });
    assert.deepEqual(found(data), ['duplicate_id']);
  });

  test('a taxonomy id used twice in one list is reported', () => {
    const data = dataset([rule()], {
      taxonomy: { ...taxonomy, accounts: [...taxonomy.accounts, { id: 'general', name: '위탁' }] },
    });
    assert.deepEqual(found(data), ['duplicate_id']);
  });

  test('a source id used twice is reported', () => {
    const data = dataset([rule()], {
      sources: { schema_version: 1, sources: [lawSource, brokerNotice, lawSource] },
    });
    assert.deepEqual(found(data), ['duplicate_id']);
  });
});

describe('dates', () => {
  test('a rule date that is not on the calendar is reported', () => {
    assert.deepEqual(found(dataset([rule({ effective_from: '2026-02-31' })])), ['invalid_date']);
  });

  test('a source date that is not on the calendar is reported', () => {
    const data = dataset([rule()], {
      sources: { schema_version: 1, sources: [{ ...lawSource, published_at: '2025-13-01' }, brokerNotice] },
    });
    assert.deepEqual(found(data), ['invalid_date']);
  });

  test('an end date on the start date is reported', () => {
    assert.deepEqual(found(dataset([rule({ effective_to: '2026-01-01' })])), ['period_order']);
  });

  test('an end date before the start date is reported', () => {
    assert.deepEqual(found(dataset([rule({ effective_to: '2025-12-31' })])), ['period_order']);
  });
});

describe('metric scope', () => {
  const limit = (patch = {}) => ({
    ...without(
      rule({
        id: 'isa_limit_e645',
        accounts: ['isa_brokerage'],
        metric: 'contribution_limit',
        value: { type: 'amount', amount: 20000000, currency: 'KRW' },
      }),
      'products',
      'component',
      'event',
    ),
    ...patch,
  });

  test('an account-level rule without products or an event is accepted', () => {
    assert.deepEqual(found(dataset([limit()])), []);
  });

  test('products on an account-level metric are reported', () => {
    assert.deepEqual(found(dataset([limit({ products: ['kr_stock_kospi'] })])), [
      'products_on_account_metric',
    ]);
  });

  test('a combination metric without products is reported', () => {
    assert.deepEqual(found(dataset([without(rule(), 'products')])), ['missing_products']);
  });

  test('a combination metric without an event is reported', () => {
    assert.deepEqual(found(dataset([without(rule(), 'event')])), ['missing_event']);
  });
});

describe('rate range', () => {
  test('a rate above 1 is reported, it is likely a percentage', () => {
    const value = { type: 'rate', rate: '5', base: 'sale_proceeds' };
    assert.deepEqual(found(dataset([rule({ value })])), ['rate_out_of_range']);
  });

  test('a rate of exactly 1 is accepted', () => {
    const value = { type: 'rate', rate: '1', base: 'sale_proceeds' };
    assert.deepEqual(found(dataset([rule({ value })])), []);
  });
});

describe('overlapping rules', () => {
  const earlier = rule({ id: 'kospi_stt_8c89', effective_from: '2025-01-01', effective_to: '2026-01-01' });

  test('two rules for the same cell with overlapping periods are reported', () => {
    const overlapping = rule({ id: 'kospi_stt_8c89', effective_from: '2025-01-01', effective_to: '2026-06-01' });
    assert.deepEqual(found(dataset([overlapping, rule()])), ['overlapping_rules']);
  });

  test('two open-ended rules for the same cell are reported', () => {
    const other = rule({ id: 'kospi_stt_other_1b7d', effective_from: '2025-01-01' });
    assert.deepEqual(found(dataset([other, rule()])), ['overlapping_rules']);
  });

  test('a rule that starts on the day the previous one ends is accepted', () => {
    assert.deepEqual(found(dataset([earlier, rule()])), []);
  });

  test('rules that share only one of several accounts are still reported', () => {
    const wide = rule({ id: 'kospi_stt_wide_a2c8', accounts: ['general', 'isa_brokerage'] });
    assert.deepEqual(found(dataset([wide, rule()])), ['overlapping_rules']);
  });

  test('rules for different components of one metric are accepted', () => {
    const farmTax = rule({ id: 'kospi_rst_ce1c', component: 'rural_special_tax' });
    assert.deepEqual(found(dataset([farmTax, rule()])), []);
  });

  test('rules for different products are accepted', () => {
    const us = rule({ id: 'us_stt_dade', products: ['us_stock'] });
    assert.deepEqual(found(dataset([us, rule()])), []);
  });

  test('rules with different conditions are accepted', () => {
    const offExchange = rule({ id: 'kospi_stt_otc_2acf', conditions: ['장외 거래'] });
    assert.deepEqual(found(dataset([offExchange, rule({ conditions: ['증권시장에서 거래'] })])), []);
  });

  test('a proposed rule over an enacted rule is accepted', () => {
    const proposal = rule({ id: 'kospi_stt_proposal_741c', legal_status: 'proposed', review_status: 'unverified' });
    assert.deepEqual(found(dataset([proposal, rule()])), []);
  });
});

describe('source priority', () => {
  test('an enacted rule checked only against a non-law source is reported', () => {
    assert.deepEqual(found(dataset([rule({ sources: [{ id: 'broker_notice' }] })])), [
      'law_source_required',
    ]);
  });

  test('an unverified enacted rule without a law source is accepted', () => {
    const unverified = without(
      rule({ sources: [{ id: 'broker_notice' }], review_status: 'unverified' }),
      'checked_at',
    );
    assert.deepEqual(found(dataset([unverified])), []);
  });

  test('a provider notice checked against a disclosure is accepted', () => {
    const fee = rule({ legal_status: 'notice', sources: [{ id: 'broker_notice' }] });
    assert.deepEqual(found(dataset([fee])), []);
  });
});

describe('ineligible combinations', () => {
  const isaCannotBuyUs = eligibilityRule({ accounts: ['isa_brokerage'], state: 'ineligible' });

  test('a tax rule on a combination marked ineligible is reported', () => {
    const tax = rule({ id: 'isa_us_stt_272a', accounts: ['isa_brokerage'], products: ['us_stock'] });
    assert.deepEqual(found(dataset([isaCannotBuyUs, tax])), ['rule_on_ineligible']);
  });

  test('a tax rule on the same product in another account is accepted', () => {
    const tax = rule({ id: 'general_us_stt_ff06', products: ['us_stock'] });
    assert.deepEqual(found(dataset([isaCannotBuyUs, tax])), []);
  });

  test('a tax rule that ended before the combination became ineligible is accepted', () => {
    const later = eligibilityRule({ accounts: ['isa_brokerage'], state: 'ineligible', effective_from: '2027-01-01' });
    const tax = rule({
      id: 'isa_us_stt_272a',
      accounts: ['isa_brokerage'],
      products: ['us_stock'],
      effective_to: '2027-01-01',
    });
    assert.deepEqual(found(dataset([later, tax])), []);
  });
});

describe('spelling', () => {
  const withCondition = (condition) => dataset([rule({ conditions: [condition] })]);
  const withText = (text) => dataset([rule({ value: { type: 'text', text } })]);

  test('a condition with a trailing space is reported', () => {
    assert.deepEqual(found(withCondition('국내 상장 주식 ')), ['unnormalized_text']);
  });

  test('a condition with a leading space is reported', () => {
    assert.deepEqual(found(withCondition(' 국내 상장 주식')), ['unnormalized_text']);
  });

  test('a condition that is not in NFC is reported', () => {
    assert.deepEqual(found(withCondition('국내 상장 주식'.normalize('NFD'))), ['unnormalized_text']);
  });

  test('a condition with two spaces in a row is reported', () => {
    assert.deepEqual(found(withCondition('국내  상장 주식')), ['unnormalized_text']);
  });

  test('a condition with a tab is reported', () => {
    assert.deepEqual(found(withCondition('국내\t상장 주식')), ['unnormalized_text']);
  });

  test('a condition with a no-break space is reported', () => {
    assert.deepEqual(found(withCondition('국내 상장 주식')), ['unnormalized_text']);
  });

  test('a text value with trailing spaces is reported', () => {
    assert.deepEqual(found(withText('연 1회 가입  ')), ['unnormalized_text']);
  });

  test('a text value that is not in NFC is reported', () => {
    assert.deepEqual(found(withText('연 1회 가입'.normalize('NFD'))), ['unnormalized_text']);
  });

  test('a text value with an ideographic space is reported', () => {
    assert.deepEqual(found(withText('연　1회 가입')), ['unnormalized_text']);
  });

  test('a condition and a text value with single inner spaces are not reported', () => {
    const clean = rule({ conditions: ['국내 상장 주식', '거주자'], value: { type: 'text', text: '연 1회 가입' } });
    assert.deepEqual(found(dataset([clean])), []);
  });

  test('a condition with a zero-width space is reported', () => {
    assert.deepEqual(found(withCondition('국내​상장 주식')), ['unnormalized_text']);
  });

  test('a condition with a soft hyphen is reported', () => {
    assert.deepEqual(found(withCondition('국내 상장­주식')), ['unnormalized_text']);
  });

  test('a condition with a Hangul filler is reported', () => {
    assert.deepEqual(found(withCondition('국내 상장 주식ㅤ')), ['unnormalized_text']);
  });

  test('a text value with a zero-width joiner is reported', () => {
    assert.deepEqual(found(withText('연 1회‍ 가입')), ['unnormalized_text']);
  });

  test('Korean text with digits and punctuation is not reported', () => {
    const clean = rule({ conditions: ['보유 비율 5% 이상, (대주주)', '국내·해외 주식'], value: { type: 'text', text: '연 1회 가입' } });
    assert.deepEqual(found(dataset([clean])), []);
  });

  test('the message names an invisible character by its code point', () => {
    const [problem] = checkDataset(withCondition('국내​상장 주식'));
    assert.equal(problem.message, 'conditions[0] "국내​상장 주식" has an invisible character U+200B');
  });

  test('the message names the field and what is wrong', () => {
    const [condition] = checkDataset(dataset([rule({ conditions: ['거주자', '국내 상장 주식 '] })]));
    assert.equal(condition.message, 'conditions[1] "국내 상장 주식 " has whitespace at the start or the end');
    const [text] = checkDataset(withText('연 1회 가입'.normalize('NFD')));
    assert.match(text.message, /^value\.text ".*" is not in NFC$/);
  });
});
