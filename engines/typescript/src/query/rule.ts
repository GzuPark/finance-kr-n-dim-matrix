/** The rule vocabulary of `schemas/rules.schema.json`. `test/vocabulary.test.ts` compares these lists with the schema. */
export const RULE_STATES = ['value', 'exempt', 'deferred', 'not_applicable', 'unknown', 'allowed', 'ineligible'] as const;
export const LEGAL_STATUSES = ['proposed', 'passed', 'enacted', 'notice'] as const;
export const REVIEW_STATUSES = ['unverified', 'source_checked', 'verified', 'conflict'] as const;

export type RuleState = (typeof RULE_STATES)[number];
export type LegalStatus = (typeof LEGAL_STATUSES)[number];
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

/**
 * "Pending" for the filter (QUERY.md step 3) and for the listing order. A Record, so a new legal status
 * does not compile until someone decides which side it is on.
 */
const PENDING: Readonly<Record<LegalStatus, boolean>> = { proposed: true, passed: true, enacted: false, notice: false };

export const isPending = (status: LegalStatus): boolean => PENDING[status];
