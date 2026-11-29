export const RULE_STATES = ['value', 'exempt', 'deferred', 'not_applicable', 'unknown', 'allowed', 'ineligible'] as const;
export const LEGAL_STATUSES = ['proposed', 'passed', 'enacted', 'notice'] as const;
export const REVIEW_STATUSES = ['unverified', 'source_checked', 'verified', 'conflict'] as const;
export const SITUATIONS = ['non_annuity_withdrawal', 'pension_over_threshold_separate'] as const;

export type RuleState = (typeof RULE_STATES)[number];
export type LegalStatus = (typeof LEGAL_STATUSES)[number];
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
export type Situation = (typeof SITUATIONS)[number];

const PENDING: Readonly<Record<LegalStatus, boolean>> = { proposed: true, passed: true, enacted: false, notice: false };

export const isPending = (status: LegalStatus): boolean => PENDING[status];
