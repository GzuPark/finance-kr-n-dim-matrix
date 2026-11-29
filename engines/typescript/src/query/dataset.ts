import type { LegalStatus, RateBase, ReviewStatus, RuleState, Situation } from './rule.ts';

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

export type Metric = Member & ({ readonly scope: 'combination' } | { readonly scope: 'account' });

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

/** `YYYY-MM-DD`. */
export type IsoDate = `${number}-${number}-${number}`;

export type Value =
  | { readonly type: 'rate'; readonly rate: string; readonly base: RateBase }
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
  readonly situation?: Situation;
  readonly event?: string;
  readonly effective_from: IsoDate;
  readonly effective_to: IsoDate | null;
  readonly date_basis: string;
  readonly legal_status: LegalStatus;
  readonly review_status: ReviewStatus;
  readonly promulgated_at?: IsoDate;
  readonly sources?: readonly { readonly id: string; readonly locator?: string }[];
  readonly checked_at?: IsoDate;
  readonly note?: string;
};

export type RuleOutcome =
  | { readonly state: 'value'; readonly value: Value }
  | { readonly state: Exclude<RuleState, 'value'>; readonly value?: never };

export type Rule = RuleCommon & RuleOutcome;

/**
 * One dataset built from one taxonomy, one sources file, and any number of rule files.
 * Iteration order of each map is part of the contract:
 * - accounts, products, metrics, components: taxonomy order
 * - sources: file order
 * - rules: rule ID in lexicographic order. This is not the listing order, which `compareForListing` owns
 */
export type Dataset = {
  readonly accounts: ReadonlyMap<string, Account>;
  readonly products: ReadonlyMap<string, Product>;
  readonly metrics: ReadonlyMap<string, Metric>;
  readonly components: ReadonlyMap<string, Member>;
  readonly sources: ReadonlyMap<string, Source>;
  readonly rules: ReadonlyMap<string, Rule>;
};

export type Origin =
  | { readonly input: 'taxonomy' }
  | { readonly input: 'sources' }
  | { readonly input: 'rules'; readonly label: string };

export type ItemKind = 'account' | 'product' | 'metric' | 'component' | 'source' | 'rule';

export type DataProblem = { readonly message: string } & (
  | { readonly code: 'unsupported_version'; readonly origin: Origin; readonly found: unknown }
  | {
      readonly code: 'malformed_file';
      readonly origin: Origin;
      /** The list that is missing, not an array, or holds a bad item. Absent when the whole file is not an object. */
      readonly key?: string;
      /** Set when the list is fine but this item of it is not an object with a string `id`. */
      readonly index?: number;
    }
  | {
      readonly code: 'duplicate_id';
      readonly kind: ItemKind;
      readonly id: string;
      /** Every place that holds the ID, in the order found. Two or more. */
      readonly origins: readonly Origin[];
    }
  | {
      readonly code: 'unknown_component';
      readonly origin: Origin;
      readonly rule: string;
      /** Not always a string, since the input is parsed JSON. */
      readonly component: unknown;
    }
);

/** Thrown by `createDataset`. Carries every problem found, and never none. */
export class DataError extends Error {
  readonly problems: readonly [DataProblem, ...DataProblem[]];

  constructor(problems: readonly [DataProblem, ...DataProblem[]]) {
    super(problems.map((problem) => problem.message).join('\n'));
    this.name = 'DataError';
    this.problems = problems;
  }
}

type Entry<T> = { readonly item: T; readonly origin: Origin };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const where = (origin: Origin): string => (origin.input === 'rules' ? `rules file ${origin.label}` : origin.input);

function acceptFile<K extends string>(
  file: unknown,
  origin: Origin,
  keys: readonly K[],
  problems: DataProblem[],
): Record<K, readonly unknown[]> | undefined {
  if (!isObject(file)) {
    problems.push({ code: 'malformed_file', origin, message: `${where(origin)}: not a JSON object` });
    return undefined;
  }
  if (file['schema_version'] !== 1) {
    const found = file['schema_version'];
    problems.push({
      code: 'unsupported_version',
      origin,
      found,
      message: `${where(origin)}: schema_version is ${JSON.stringify(found)}, only 1 is supported`,
    });
    return undefined;
  }
  const own: Record<string, unknown> = JSON.parse(JSON.stringify(file));
  const lists = {} as Record<K, readonly unknown[]>;
  let usable = true;
  for (const key of keys) {
    const list = own[key];
    if (Array.isArray(list)) {
      const index = list.findIndex((item) => !isObject(item) || typeof item['id'] !== 'string');
      if (index === -1) {
        lists[key] = list;
      } else {
        usable = false;
        problems.push({
          code: 'malformed_file',
          origin,
          key,
          index,
          message: `${where(origin)}: ${key}[${index}] is not an object with a string id`,
        });
      }
    } else {
      usable = false;
      problems.push({ code: 'malformed_file', origin, key, message: `${where(origin)}: ${key} is missing or not an array` });
    }
  }
  return usable ? lists : undefined;
}

function indexById<T extends { readonly id: string }>(
  kind: ItemKind,
  entries: readonly Entry<T>[],
  problems: DataProblem[],
): Map<string, T> {
  const index = new Map<string, T>();
  const holders = new Map<string, Origin[]>();
  for (const { item, origin } of entries) {
    index.set(item.id, item);
    const seen = holders.get(item.id);
    if (seen) seen.push(origin);
    else holders.set(item.id, [origin]);
  }
  for (const [id, origins] of holders) {
    if (origins.length < 2) continue;
    problems.push({
      code: 'duplicate_id',
      kind,
      id,
      origins,
      message: `${kind} ${id}: defined ${origins.length} times, in ${origins.map(where).join(', ')}`,
    });
  }
  return index;
}

const entriesOf = <T>(list: readonly unknown[], origin: Origin): Entry<T>[] =>
  list.map((item) => ({ item: item as T, origin }));

/**
 * Merges files that already passed the schemas and `tools/check-dataset.mjs`.
 * Throws a `DataError` only when it cannot build or order the dataset without guessing.
 */
export function createDataset(input: DatasetInput): Dataset {
  const problems: DataProblem[] = [];
  const taxonomyOrigin: Origin = { input: 'taxonomy' };
  const sourcesOrigin: Origin = { input: 'sources' };

  const taxonomy = acceptFile(input.taxonomy, taxonomyOrigin, ['accounts', 'products', 'metrics', 'components'], problems);
  const sourcesFile = acceptFile(input.sources, sourcesOrigin, ['sources'], problems);
  const ruleEntries: Entry<Rule>[] = [];
  for (const label of Object.keys(input.rules).sort()) {
    const file = input.rules[label];
    const origin: Origin = { input: 'rules', label };
    const lists = acceptFile(file, origin, ['rules'], problems);
    if (lists) for (const entry of entriesOf<Rule>(lists.rules, origin)) ruleEntries.push(entry);
  }
  // Only so that the problems of a DataError come out the same for any order of rules. Listing order is `compareForListing`'s.
  ruleEntries.sort((a, b) => (a.item.id < b.item.id ? -1 : a.item.id > b.item.id ? 1 : 0));

  const accounts = indexById('account', entriesOf<Account>(taxonomy?.accounts ?? [], taxonomyOrigin), problems);
  const products = indexById('product', entriesOf<Product>(taxonomy?.products ?? [], taxonomyOrigin), problems);
  const metrics = indexById('metric', entriesOf<Metric>(taxonomy?.metrics ?? [], taxonomyOrigin), problems);
  const components = indexById('component', entriesOf<Member>(taxonomy?.components ?? [], taxonomyOrigin), problems);
  const sources = indexById('source', entriesOf<Source>(sourcesFile?.sources ?? [], sourcesOrigin), problems);
  const rules = indexById('rule', ruleEntries, problems);

  if (taxonomy) {
    for (const { item, origin } of ruleEntries) {
      if (item.component === undefined || components.has(item.component)) continue;
      problems.push({
        code: 'unknown_component',
        origin,
        rule: item.id,
        component: item.component,
        message: `${where(origin)}: rule ${item.id} names component ${JSON.stringify(item.component)}, which the taxonomy lacks`,
      });
    }
  }

  const [first, ...rest] = problems;
  if (first) throw new DataError([first, ...rest]);
  return { accounts, products, metrics, components, sources, rules };
}
