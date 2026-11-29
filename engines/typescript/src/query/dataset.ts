/** What the caller passes. Each value is the parsed JSON of one file. */
export type DatasetInput = {
  readonly taxonomy: unknown;
  readonly sources: unknown;
  /** Keys are labels the caller chooses, usually file names. They are only repeated in problems. */
  readonly rules: Readonly<Record<string, unknown>>;
};

export type Member = { readonly id: string; readonly name: string; readonly note?: string };

export type Account = Member;

export type Product = Member & {
  readonly kind: string;
  readonly listing: string;
  readonly exposure?: string;
};

export type Metric = Member & { readonly scope: 'combination' | 'account' };

export type Source = {
  readonly id: string;
  readonly kind: string;
  readonly publisher: string;
  readonly title: string;
  readonly url: string;
  readonly terms_of_use: string;
  readonly identifier?: string;
  readonly published_at?: string;
  readonly checked_at?: string;
};

/** `YYYY-MM-DD`. Compared as strings, which the half-open period rule relies on. */
export type IsoDate = string;

export type Value =
  | { readonly type: 'rate'; readonly rate: string; readonly base: string }
  | { readonly type: 'amount'; readonly amount: number; readonly currency: string }
  | { readonly type: 'duration'; readonly years: number }
  | { readonly type: 'text'; readonly text: string };

type RuleCommon = {
  readonly id: string;
  readonly accounts: readonly string[];
  /** Absent means the rule has no product. */
  readonly products?: readonly string[];
  readonly metric: string;
  readonly component?: string;
  readonly conditions?: readonly string[];
  readonly event?: string;
  readonly effective_from: IsoDate;
  readonly effective_to: IsoDate | null;
  readonly date_basis: string;
  readonly legal_status: 'proposed' | 'passed' | 'enacted' | 'notice';
  readonly review_status: 'unverified' | 'source_checked' | 'verified' | 'conflict';
  readonly promulgated_at?: IsoDate;
  readonly sources?: readonly { readonly id: string; readonly locator?: string }[];
  readonly checked_at?: IsoDate;
  readonly note?: string;
};

/** `state: 'value'` carries a value and every other state has none, as in the schema. */
export type Rule = RuleCommon &
  (
    | { readonly state: 'value'; readonly value: Value }
    | {
        readonly state: 'exempt' | 'deferred' | 'not_applicable' | 'unknown' | 'allowed' | 'ineligible';
        readonly value?: never;
      }
  );

/**
 * One dataset built from one taxonomy, one sources file, and any number of rule files.
 * Iteration order of each map is part of the contract:
 * - accounts, products, metrics, components: taxonomy order
 * - sources: file order
 * - rules: rule ID in lexicographic order, so the order of the rule files never shows
 */
export type Dataset = {
  readonly accounts: ReadonlyMap<string, Account>;
  readonly products: ReadonlyMap<string, Product>;
  readonly metrics: ReadonlyMap<string, Metric>;
  readonly components: ReadonlyMap<string, Member>;
  readonly sources: ReadonlyMap<string, Source>;
  readonly rules: ReadonlyMap<string, Rule>;
};

type Item = { readonly id: string };

const byId = <T extends Item>(items: readonly T[]): Map<string, T> => new Map(items.map((item) => [item.id, item]));

/**
 * Merges files that already passed the schemas and `tools/check-dataset.mjs`.
 */
export function createDataset(input: DatasetInput): Dataset {
  const taxonomy = input.taxonomy as Record<string, readonly any[]>;
  const sources = input.sources as { sources: readonly Source[] };
  const rules = Object.values(input.rules).flatMap((file) => (file as { rules: readonly Rule[] }).rules);
  rules.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return {
    accounts: byId(taxonomy.accounts as Account[]),
    products: byId(taxonomy.products as Product[]),
    metrics: byId(taxonomy.metrics as Metric[]),
    components: byId(taxonomy.components as Member[]),
    sources: byId(sources.sources),
    rules: byId(rules),
  };
}
