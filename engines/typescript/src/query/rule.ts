/** The rule vocabulary of `schemas/rules.schema.json`. `test/vocabulary.test.ts` compares these lists with the schema. */
export const RULE_STATES = ['value', 'exempt', 'deferred', 'not_applicable', 'unknown', 'allowed', 'ineligible'] as const;
export const LEGAL_STATUSES = ['proposed', 'passed', 'enacted', 'notice'] as const;
export const REVIEW_STATUSES = ['unverified', 'source_checked', 'verified', 'conflict'] as const;

export type RuleState = (typeof RULE_STATES)[number];
export type LegalStatus = (typeof LEGAL_STATUSES)[number];
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
