use std::collections::BTreeSet;

use serde::Serialize;

use crate::cell::{CellResult, Target, ValidCell, find, has_own_rule, in_period, resolve, select};
use crate::day::Day;
use crate::error::{DateKey, IdKind, QueryError, QueryProblem};
use crate::rule::Rule;
use crate::taxonomy::{Member, Metric, Taxonomy};

/// Many cells of one date, with the keys of the TypeScript engine's `grid`.
#[derive(Debug, Clone, Copy)]
pub struct GridQuery<'a> {
    pub date: &'a str,
    /// The accounts to include. `None` selects the default accounts.
    pub accounts: Option<&'a [&'a str]>,
    /// The axis to fix. `None` asks the full grid.
    pub slice: Option<GridSlice<'a>>,
    pub include_pending: bool,
    pub include_unverified: bool,
}

/// The accounts and flags of a grid, without a slice: whether a metric stays
/// depends on every product of the included accounts.
#[derive(Debug, Clone, Copy)]
pub struct RuledMetricsQuery<'a> {
    pub date: &'a str,
    /// The accounts to include. `None` selects the default accounts.
    pub accounts: Option<&'a [&'a str]>,
    pub include_pending: bool,
    pub include_unverified: bool,
}

/// One axis fixed at one ID.
#[derive(Debug, Clone, Copy)]
pub enum GridSlice<'a> {
    Account(&'a str),
    Product(&'a str),
    Metric(&'a str),
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Axis {
    Account,
    Product,
    Metric,
}

impl<'a> GridSlice<'a> {
    fn fixes(&self) -> (Axis, &'a str) {
        match *self {
            GridSlice::Account(id) => (Axis::Account, id),
            GridSlice::Product(id) => (Axis::Product, id),
            GridSlice::Metric(id) => (Axis::Metric, id),
        }
    }
}

/// Whether the slice keeps `id` on `axis`. An axis the slice does not fix
/// keeps every ID.
fn keeps(query: &GridQuery<'_>, axis: Axis, id: &str) -> bool {
    match query.slice.as_ref().map(GridSlice::fixes) {
        Some((fixed, fixed_id)) if fixed == axis => fixed_id == id,
        _ => true,
    }
}

/// The selected accounts and their cells, in taxonomy order. Metrics asked
/// per account have no product, so they are listed apart.
#[derive(Debug, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct GridResult {
    accounts: Vec<String>,
    combination: Vec<CombinationCell>,
    account: Vec<AccountCell>,
}

impl GridResult {
    pub fn accounts(&self) -> &[String] {
        &self.accounts
    }

    pub fn combination(&self) -> &[CombinationCell] {
        &self.combination
    }

    pub fn account(&self) -> &[AccountCell] {
        &self.account
    }
}

/// A cell of a metric asked per account and product.
#[derive(Debug, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct CombinationCell {
    account: String,
    product: String,
    metric: String,
    result: CellResult,
}

impl CombinationCell {
    pub fn account(&self) -> &str {
        &self.account
    }

    pub fn product(&self) -> &str {
        &self.product
    }

    pub fn metric(&self) -> &str {
        &self.metric
    }

    pub fn result(&self) -> &CellResult {
        &self.result
    }
}

/// A cell of a metric asked per account, which has no product.
#[derive(Debug, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct AccountCell {
    account: String,
    metric: String,
    result: CellResult,
}

impl AccountCell {
    pub fn account(&self) -> &str {
        &self.account
    }

    pub fn metric(&self) -> &str {
        &self.metric
    }

    pub fn result(&self) -> &CellResult {
        &self.result
    }
}

pub(crate) fn grid(
    taxonomy: &Taxonomy,
    rules: &[Rule],
    query: &GridQuery<'_>,
) -> Result<GridResult, QueryError> {
    let (date, accounts) = select_accounts(
        taxonomy,
        rules,
        query.date,
        query.slice.as_ref(),
        query.accounts,
    )?;
    let accounts: Vec<&Member> = accounts
        .into_iter()
        .filter(|account| keeps(query, Axis::Account, account.id()))
        .collect();
    let ask = |target| {
        resolve(select(
            rules,
            &ValidCell::on(
                date,
                target,
                query.include_pending,
                query.include_unverified,
            ),
        ))
    };
    let products: Vec<&Member> = taxonomy
        .products()
        .iter()
        .filter(|product| keeps(query, Axis::Product, product.id()))
        .collect();
    let metrics: Vec<&Metric> = taxonomy
        .metrics()
        .iter()
        .filter(|metric| keeps(query, Axis::Metric, metric.id()))
        .collect();
    // A product slice has no product to ask a metric per account with.
    let account_metrics: &[&Metric] = match query.slice {
        Some(GridSlice::Product(_)) => &[],
        _ => &metrics,
    };
    let mut combination = Vec::new();
    let mut account_cells = Vec::new();
    for account in &accounts {
        for product in &products {
            for metric in &metrics {
                if let Some(target) = Target::combination(account, product, metric) {
                    combination.push(CombinationCell {
                        account: account.id().to_owned(),
                        product: product.id().to_owned(),
                        metric: metric.id().to_owned(),
                        result: ask(target),
                    });
                }
            }
        }
        for metric in account_metrics {
            if let Some(target) = Target::account(account, metric) {
                account_cells.push(AccountCell {
                    account: account.id().to_owned(),
                    metric: metric.id().to_owned(),
                    result: ask(target),
                });
            }
        }
    }
    Ok(GridResult {
        accounts: accounts
            .iter()
            .map(|account| account.id().to_owned())
            .collect(),
        combination,
        account: account_cells,
    })
}

/// The metrics, in taxonomy order, with a rule of their own in some cell of
/// the included accounts. A rule an ineligible combination hides counts; the
/// ineligible answer the other metrics inherit from `eligibility` does not.
pub(crate) fn ruled_metrics<'t>(
    taxonomy: &'t Taxonomy,
    rules: &[Rule],
    query: &RuledMetricsQuery<'_>,
) -> Result<Vec<&'t str>, QueryError> {
    let (date, accounts) = select_accounts(taxonomy, rules, query.date, None, query.accounts)?;
    let ruled = |target| {
        has_own_rule(
            rules,
            &ValidCell::on(
                date,
                target,
                query.include_pending,
                query.include_unverified,
            ),
        )
    };
    Ok(taxonomy
        .metrics()
        .iter()
        .filter(|metric| {
            accounts.iter().any(|account| {
                Target::account(account, metric).is_some_and(ruled)
                    || taxonomy.products().iter().any(|product| {
                        Target::combination(account, product, metric).is_some_and(ruled)
                    })
            })
        })
        .map(Metric::id)
        .collect())
}

/// The date and the accounts to include, in taxonomy order, after checking
/// the date, the slice, and the given accounts in that order.
fn select_accounts<'t, 'q>(
    taxonomy: &'t Taxonomy,
    rules: &[Rule],
    date: &'q str,
    slice: Option<&GridSlice<'_>>,
    given: Option<&[&str]>,
) -> Result<(Day<'q>, Vec<&'t Member>), QueryError> {
    let mut problems = Vec::new();
    let date = Day::check(DateKey::Date, date, &mut problems);
    if let Some(slice) = slice {
        check_slice(taxonomy, slice, &mut problems);
    }
    let mut unique = BTreeSet::new();
    for &id in given.unwrap_or_default() {
        if unique.insert(id) {
            find(
                taxonomy.accounts(),
                Member::id,
                IdKind::Account,
                id,
                &mut problems,
            );
        }
    }
    let (Some(date), true) = (date, problems.is_empty()) else {
        return Err(QueryError::new(problems));
    };
    let accounts = taxonomy
        .accounts()
        .iter()
        .filter(|account| match given {
            Some(_) => unique.contains(account.id()),
            None => in_effect(rules, account.id(), date),
        })
        .collect();
    Ok((date, accounts))
}

/// Whether a rule of the account is in effect on `date`, not counting
/// proposals. The default selection ignores `include_pending` and
/// `include_unverified`, which change only what a cell holds.
fn in_effect(rules: &[Rule], account: &str, date: Day<'_>) -> bool {
    rules.iter().any(|rule| {
        !rule.pending && in_period(rule, date) && rule.accounts.iter().any(|id| id == account)
    })
}

fn check_slice(taxonomy: &Taxonomy, slice: &GridSlice<'_>, problems: &mut Vec<QueryProblem>) {
    match slice.fixes() {
        (Axis::Account, id) => {
            find(
                taxonomy.accounts(),
                Member::id,
                IdKind::Account,
                id,
                problems,
            );
        }
        (Axis::Product, id) => {
            find(
                taxonomy.products(),
                Member::id,
                IdKind::Product,
                id,
                problems,
            );
        }
        (Axis::Metric, id) => {
            find(taxonomy.metrics(), Metric::id, IdKind::Metric, id, problems);
        }
    }
}
