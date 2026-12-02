export type Dataset = { 
/**
 * The parsed taxonomy file, as `JSON.parse` gives it.
 */
taxonomy: unknown, 
/**
 * The parsed sources file.
 */
sources: unknown, 
/**
 * Each parsed rule file, by a name the problems use, in the order of
 * the object's keys.
 */
rules: { [key in string]: unknown }, };

export type CellQuery = { date: string, account: string, product?: string, metric: string, include_pending?: boolean, include_unverified?: boolean, };

export type CellResult = { "status": "resolved", entries: Array<Entry>, } | { "status": "unknown", entries: [], } | { "status": "ineligible", entries: [], eligibility_rule: string, };

export type Entry = { rule_id: string, component?: string, conditions?: Array<string>, state: string, value?: JsonValue, };

export type SelectableSituation = "pension_over_threshold_separate";

export type DisplayQuery = { date: string, account: string, product?: string, metric: string, include_pending?: boolean, include_unverified?: boolean, situation?: SelectableSituation, };

export type TableQuery = { date: string, cells: Array<TableCell>, include_pending?: boolean, include_unverified?: boolean, situation?: SelectableSituation, };

export type TableCell = { account: string, product?: string, metric: string, };

export type DisplayTable = { cells: Array<MarkedCell>, footnotes: Array<string>, };

export type SliceQuery = { date: string, accounts?: Array<string>, include_pending?: boolean, axis: Axis, id: string, situation?: SelectableSituation, };

export type Slice = { axis: Axis, id: string, 
/**
 * The cells of metrics asked per account and product.
 */
combination?: SliceTable, 
/**
 * The cells of metrics asked per account.
 */
account?: SliceTable, 
/**
 * One numbering over both tables, the combination one first, each read
 * row by row.
 */
footnotes: Array<string>, };

export type SliceTable = { rowAxis: Axis, columnAxis: Axis, rows: Array<SliceMember>, columns: Array<SliceMember>, cells: Array<Array<MarkedCell>>, };

export type SliceMember = { id: string, name: string, };

export type Axis = "account" | "product" | "metric";

export type Taxonomy = { accounts: Array<Account>, products: Array<Product>, metrics: Array<Metric>, components: Array<Member>, };

export type Scope = "combination" | "account";

export type GridQuery = { date: string, 
/**
 * The accounts to put in. Absent selects the default accounts.
 */
accounts?: Array<string>, slice?: GridSlice, include_pending?: boolean, include_unverified?: boolean, };

export type GridSlice = { axis: "account" | "product" | "metric", id: string, };

export type GridResult<R> = { accounts: Array<string>, combination: Array<CombinationCell<R>>, account: Array<AccountCell<R>>, };

export type CombinationCell<R> = { account: string, product: string, metric: string, result: R, };

export type AccountCell<R> = { account: string, metric: string, result: R, };

export type DiffGridQuery = { from: string, to: string, 
/**
 * The accounts to put in. Absent selects the accounts with a rule in
 * effect on either date.
 */
accounts?: Array<string>, slice?: GridSlice, include_pending?: boolean, include_unverified?: boolean, };

export type DiffQuery = { from: string, to: string, account: string, product?: string, metric: string, include_pending?: boolean, include_unverified?: boolean, };

export type DiffResult = { from_status: DiffStatus, to_status: DiffStatus, changes: Array<Change>, };

export type DiffStatus = "resolved" | "unknown" | "ineligible";

export type Change = { component?: string, conditions?: Array<string>, } & ({ "kind": "added", to: Side, } | { "kind": "removed", from: Side, } | { "kind": "state_changed", from: Side, to: Side, } | { "kind": "value_changed", from: Side, to: Side, });

export type Side = { rule_id: string, state: string, value?: JsonValue, };

export type JsonValue = number | string | boolean | Array<JsonValue> | { [key in string]: JsonValue } | null;

export type Origin = { "input": "taxonomy" } | { "input": "sources" } | { "input": "rules", label: string, };

export type DataProblem = { "code": "invalid_json", origin: Origin, message: string, } | { "code": "unsupported_version", origin: Origin, message: string, } | { "code": "malformed_file", origin: Origin, key?: string, index?: number, message: string, } | { "code": "duplicate_id", kind: string, id: string, origins: Array<Origin>, message: string, } | { "code": "unknown_component", origin: Origin, rule: string, component: string, message: string, } | { "code": "unsupported_rate", origin: Origin, rule: string, message: string, } | { "code": "unsupported_number", origin: Origin, rule: string, message: string, } | { "code": "unsupported_rate_sum", account: string, product?: string, metric: string, message: string, };

export type QueryProblem = { "code": "invalid_date", key: string, date: string, message: string, } | { "code": "unknown_id", kind: string, id: string, message: string, } | { "code": "product_not_allowed", metric: string, product: string, message: string, } | { "code": "product_required", metric: string, message: string, } | { "code": "invalid_argument", key: string, expected: string, message: string, } | { "code": "not_in_cube", axis: string, id: string, message: string, } | { "code": "not_selectable", account: string, product?: string, metric: string, message: string, };

export type Member = { id: string, name: string, note?: string };

export type Account = Member;

export type Product = Member & { kind: string, listing: string, exposure?: string };

export type Metric = Member & { scope: Scope };

export type Recorded = { [key in string]?: JsonValue };

export type DisplayKind = "blank" | "ineligible" | "not_applicable" | "exempt" | "deferred" | "unlimited" | "no_enrollment_requirement" | "allowed" | "rate" | "amount" | "duration" | "requirement";

export type CellDisplay = { kind: "blank", text: "" } | { kind: Exclude<DisplayKind, "blank">, text: string, footnotes?: Array<string>, pending?: true };

export type MarkedCell = { kind: "blank", text: "" } | { kind: Exclude<DisplayKind, "blank">, text: string, pending?: true, marks?: Array<number> };

export class DataError extends Error {
  constructor(problems: Array<DataProblem>);
  name: "DataError";
  problems: Array<DataProblem>;
}

export class QueryError extends Error {
  constructor(problems: Array<QueryProblem>);
  name: "QueryError";
  problems: Array<QueryProblem>;
}
