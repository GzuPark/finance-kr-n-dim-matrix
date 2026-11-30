import type { RateBase, Situation } from '../query/index.ts';

/** The situations a screen can offer. `non_annuity_withdrawal` is outside the purpose, so it is not here. */
export const SELECTABLE_SITUATIONS = ['pension_over_threshold_separate'] as const satisfies readonly Situation[];
export type SelectableSituation = (typeof SELECTABLE_SITUATIONS)[number];

/** CELL_VALUE.md "7. 비율". How a rate on this base takes part in a cell's value. */
export type BaseRole = 'amount' | 'stacked' | 'other_tax';

/** One entry for every rate base the schema allows, so a new base does not compile until it has a role and a word. */
export const BASES: Readonly<Record<RateBase, { readonly role: BaseRole; readonly word: string }>> = {
  sale_proceeds: { role: 'amount', word: '매도 거래대금의' },
  trade_amount: { role: 'amount', word: '거래대금의' },
  capital_gain: { role: 'amount', word: '양도소득과세표준의' },
  fund_sale_gain: { role: 'amount', word: '집합투자증권 매도 배당소득금액의' },
  dividend: { role: 'amount', word: '배당금의' },
  income_over_allowance: { role: 'amount', word: '비과세 한도를 넘는 소득의' },
  contribution: { role: 'amount', word: '납입액의' },
  taxable_withdrawal: { role: 'amount', word: '과세 대상 인출액의' },
  account_balance: { role: 'amount', word: '적립금의' },
  withheld_income_tax: { role: 'stacked', word: '원천징수하는 소득세의' },
  income_tax_credit: { role: 'stacked', word: '공제되는 소득세액의' },
  retirement_income_tax: { role: 'other_tax', word: '이연된 퇴직소득세의' },
  foreign_tax_paid: { role: 'other_tax', word: '외국에 낸 세액의' },
};

/** Taxonomy components whose entries never take part in a cell's value. `test/vocabulary.test.ts` checks that they exist. */
export const FOREIGN_COMPONENTS: ReadonlySet<string> = new Set(['foreign_withholding_tax', 'foreign_tax_credit']);

/** A state a cell can show for entries that carry a state and no value. */
export type ShownState = 'exempt' | 'deferred' | 'unlimited' | 'no_enrollment_requirement' | 'allowed' | 'ineligible';

export const STATE_WORDS: Readonly<Record<ShownState, string>> = {
  exempt: '비과세',
  deferred: '과세이연',
  unlimited: '한도 없음',
  no_enrollment_requirement: '가입 제한 없음',
  allowed: '가능',
  ineligible: '불가',
};

export const NOT_APPLICABLE_TEXT = '—';
export const REQUIREMENT_TEXT = '요건 있음';
export const PENDING_FOOTNOTE = '시행되지 않은 안';

/** The fixed title of each axis of the cube. */
export const AXIS_TITLES = { account: '계좌', product: '상품', metric: '항목', plateMetric: '계좌 단위 항목' } as const;
