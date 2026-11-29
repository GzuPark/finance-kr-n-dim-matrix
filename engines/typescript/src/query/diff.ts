import type { ValidCell } from './arguments.ts';
import { compareForListing, resolveCell, toEntry } from './cell.ts';
import type { CellResult, CellSource, Resolution } from './cell.ts';
import type { Rule, RuleOutcome } from './dataset.ts';
import { jsonEqual } from './json-copy.ts';
import { isPending } from './rule.ts';

/** One side of a change: the rule and what it says. */
export type Side = { readonly rule_id: string } & RuleOutcome;

type Pair = { readonly component?: string; readonly conditions?: readonly string[] };

/** The type states which sides exist. `component` and `conditions` are absent when the pair has none. */
export type Change = Pair &
  (
    | { readonly kind: 'added'; readonly to: Side }
    | { readonly kind: 'removed'; readonly from: Side }
    | { readonly kind: 'state_changed' | 'value_changed'; readonly from: Side; readonly to: Side }
  );

export type DiffResult = {
  readonly from_status: CellResult['status'];
  readonly to_status: CellResult['status'];
  readonly changes: readonly Change[];
};

export type ValidDiff = { readonly from: ValidCell; readonly to: ValidCell };

const rulesOf = (resolution: Resolution): readonly Rule[] => (resolution.status === 'resolved' ? resolution.rules : []);

/** A pending rule is not the current rule's successor, so the two never pair even when their component and conditions match. */
const pairingKey = (rule: Rule): string => JSON.stringify([rule.component ?? null, rule.conditions ?? [], isPending(rule.legal_status)]);

const sameOutcome = (a: Rule, b: Rule): boolean =>
  a.state === b.state && (a.state !== 'value' || (b.state === 'value' && jsonEqual(a.value, b.value)));

function describe(rule: Rule): { readonly pair: Pair; readonly side: Side } {
  const { rule_id, component, conditions, ...outcome } = toEntry(rule);
  const pair: Pair = { ...(component !== undefined && { component }), ...(conditions !== undefined && { conditions }) };
  return { pair, side: { rule_id, ...outcome } };
}

type Found = { readonly order: Rule; readonly change: Change };

function changeOf(from: Rule | undefined, to: Rule | undefined): Found | undefined {
  if (from && to) {
    if (sameOutcome(from, to)) return undefined;
    const kind = from.state === to.state ? 'value_changed' : 'state_changed';
    const after = describe(to);
    return { order: to, change: { kind, ...after.pair, from: describe(from).side, to: after.side } };
  }
  if (to) {
    const after = describe(to);
    return { order: to, change: { kind: 'added', ...after.pair, to: after.side } };
  }
  if (from) {
    const before = describe(from);
    return { order: from, change: { kind: 'removed', ...before.pair, from: before.side } };
  }
  return undefined;
}

export function diffCell({ from, to }: ValidDiff, source: CellSource): DiffResult {
  const before = resolveCell(from, source);
  const after = resolveCell(to, source);

  const waiting = new Map<string, Rule[]>();
  for (const rule of rulesOf(before)) waiting.set(pairingKey(rule), [...(waiting.get(pairingKey(rule)) ?? []), rule]);

  const found: Found[] = [];
  for (const rule of rulesOf(after)) {
    const match = waiting.get(pairingKey(rule))?.shift();
    const one = changeOf(match, rule);
    if (one) found.push(one);
  }
  for (const unpaired of waiting.values()) {
    for (const rule of unpaired) {
      const one = changeOf(rule, undefined);
      if (one) found.push(one);
    }
  }

  const listing = compareForListing(source.componentOrder);
  found.sort((a, b) => listing(a.order, b.order));
  return { from_status: before.status, to_status: after.status, changes: found.map(({ change }) => change) };
}
