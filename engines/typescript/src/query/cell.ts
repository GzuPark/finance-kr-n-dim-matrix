import type { Day, ValidCell } from './arguments.ts';
import { jsonCopy } from './json-copy.ts';
import type { Rule, RuleOutcome } from './dataset.ts';
import { isPending } from './rule.ts';

/** One selected rule, copied. A key the rule lacks is absent, never `undefined`. */
export type Entry = {
  readonly rule_id: string;
  readonly component?: string;
  readonly conditions?: readonly string[];
} & RuleOutcome;

export type CellResult =
  | { readonly status: 'resolved'; readonly entries: readonly [Entry, ...Entry[]] }
  | { readonly status: 'unknown'; readonly entries: readonly [] }
  | { readonly status: 'ineligible'; readonly entries: readonly []; readonly eligibility_rule: string };

export type CellSource = {
  readonly rules: readonly Rule[];
  readonly componentOrder: readonly string[];
};

export type Resolution =
  | { readonly status: 'resolved'; readonly rules: readonly [Rule, ...Rule[]] }
  | { readonly status: 'unknown' }
  | { readonly status: 'ineligible'; readonly because: Rule };

export const inPeriod = (rule: Rule, date: Day): boolean =>
  rule.effective_from <= date && (rule.effective_to === null || date < rule.effective_to);

type Target = {
  readonly date: Day;
  readonly account: string;
  readonly product: string | undefined;
  readonly metric: string;
  readonly includePending: boolean;
  readonly includeUnverified: boolean;
};

function select(rules: readonly Rule[], target: Target): Rule[] {
  const { product } = target;
  return rules.filter(
    (rule) =>
      rule.metric === target.metric &&
      rule.accounts.includes(target.account) &&
      (product === undefined ? rule.products === undefined : rule.products?.includes(product) === true) &&
      inPeriod(rule, target.date) &&
      (target.includePending || !isPending(rule.legal_status)) &&
      (target.includeUnverified || rule.review_status !== 'unverified'),
  );
}

type Comparison = (a: Rule, b: Rule) => number;

const byComponent = (componentOrder: readonly string[]): Comparison => {
  const rank = (rule: Rule) => (rule.component === undefined ? -1 : componentOrder.indexOf(rule.component));
  return (a, b) => rank(a) - rank(b);
};

const currentBeforePending: Comparison = (a, b) => Number(isPending(a.legal_status)) - Number(isPending(b.legal_status));

const byRuleId: Comparison = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function compareForListing(componentOrder: readonly string[]): Comparison {
  const keys = [byComponent(componentOrder), currentBeforePending, byRuleId];
  return (a, b) => {
    for (const compare of keys) {
      const order = compare(a, b);
      if (order !== 0) return order;
    }
    return 0;
  };
}

const ELIGIBILITY = 'eligibility';

const targetOf = (cell: ValidCell): Target => ({
  date: cell.date,
  account: cell.account.id,
  product: cell.product?.id,
  metric: cell.metric.id,
  includePending: cell.includePending,
  includeUnverified: cell.includeUnverified,
});

/** Whether a rule of the cell's own metric applies, even where an eligibility rule makes `resolveCell` answer `ineligible`. */
export const hasOwnRule = (cell: ValidCell, source: CellSource): boolean => select(source.rules, targetOf(cell)).length > 0;

export function resolveCell(cell: ValidCell, source: CellSource): Resolution {
  const target = targetOf(cell);
  const listing = compareForListing(source.componentOrder);
  if (cell.product !== undefined && target.metric !== ELIGIBILITY) {
    const [because] = select(source.rules, { ...target, metric: ELIGIBILITY })
      .filter((rule) => rule.state === 'ineligible')
      .sort(listing);
    if (because) return { status: 'ineligible', because };
  }
  const [first, ...rest] = select(source.rules, target).sort(listing);
  return first === undefined ? { status: 'unknown' } : { status: 'resolved', rules: [first, ...rest] };
}

export function toEntry(rule: Rule): Entry {
  const outcome: RuleOutcome = rule.state === 'value' ? { state: 'value', value: jsonCopy(rule.value) } : { state: rule.state };
  return {
    rule_id: rule.id,
    ...(rule.component !== undefined && { component: rule.component }),
    ...(rule.conditions !== undefined && { conditions: jsonCopy(rule.conditions) }),
    ...outcome,
  };
}

export function toCellResult(resolution: Resolution): CellResult {
  if (resolution.status === 'unknown') return { status: 'unknown', entries: [] };
  if (resolution.status === 'ineligible') return { status: 'ineligible', entries: [], eligibility_rule: resolution.because.id };
  const [first, ...rest] = resolution.rules;
  return { status: 'resolved', entries: [toEntry(first), ...rest.map(toEntry)] };
}
