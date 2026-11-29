export const RULE_STATES = ['value', 'exempt', 'deferred', 'unlimited', 'no_enrollment_requirement', 'not_applicable', 'unknown', 'allowed', 'ineligible'] as const;
export const LEGAL_STATUSES = ['proposed', 'passed', 'enacted', 'notice'] as const;
export const REVIEW_STATUSES = ['unverified', 'source_checked', 'verified', 'conflict'] as const;
export const SITUATIONS = ['non_annuity_withdrawal', 'pension_over_threshold_separate'] as const;
export const RATE_BASES = [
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
] as const;

export type RuleState = (typeof RULE_STATES)[number];
export type LegalStatus = (typeof LEGAL_STATUSES)[number];
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
export type Situation = (typeof SITUATIONS)[number];
export type RateBase = (typeof RATE_BASES)[number];

const PENDING: Readonly<Record<LegalStatus, boolean>> = { proposed: true, passed: true, enacted: false, notice: false };

export const isPending = (status: LegalStatus): boolean => PENDING[status];
