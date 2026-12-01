use serde::Serialize;
use serde_json::Value;

use crate::day::Day;
use crate::error::{DateKey, IdKind, QueryError, QueryProblem};
use crate::rule::{Outcome, Rule};
use crate::taxonomy::{Member, Metric, Scope, Taxonomy};

/// One cell to look up, with the keys of `docs/data/QUERY.md`.
pub struct CellQuery<'a> {
    pub date: &'a str,
    pub account: &'a str,
    pub product: Option<&'a str>,
    pub metric: &'a str,
    pub include_pending: bool,
    pub include_unverified: bool,
}

/// A query whose inputs passed the checks of `docs/data/QUERY.md`
/// "잘못된 입력". Only `ValidCell::parse` and `ValidCell::on` make one.
pub(crate) struct ValidCell<'a> {
    date: Day<'a>,
    target: Target<'a>,
    include_pending: bool,
    include_unverified: bool,
}

/// The account, product, and metric of a query, checked against the
/// taxonomy. Only `Target::check`, `Target::combination`, and
/// `Target::account` make one.
#[derive(Clone, Copy)]
pub(crate) struct Target<'a> {
    account: &'a str,
    product: Option<&'a str>,
    metric: &'a str,
}

impl<'a> ValidCell<'a> {
    pub(crate) fn parse(
        taxonomy: &Taxonomy,
        query: &CellQuery<'a>,
    ) -> Result<ValidCell<'a>, QueryError> {
        let mut problems = Vec::new();
        let date = Day::check(DateKey::Date, query.date, &mut problems);
        let target = Target::check(
            taxonomy,
            query.account,
            query.product,
            query.metric,
            &mut problems,
        );
        let (Some(date), Some(target)) = (date, target) else {
            return Err(QueryError::new(problems));
        };
        Ok(ValidCell::on(
            date,
            target,
            query.include_pending,
            query.include_unverified,
        ))
    }

    pub(crate) fn on(
        date: Day<'a>,
        target: Target<'a>,
        include_pending: bool,
        include_unverified: bool,
    ) -> ValidCell<'a> {
        ValidCell {
            date,
            target,
            include_pending,
            include_unverified,
        }
    }
}

impl<'a> Target<'a> {
    /// A cell of a metric asked per account and product, taken from the
    /// taxonomy itself so it needs no check. `None` for any other metric.
    pub(crate) fn combination(
        account: &'a Member,
        product: &'a Member,
        metric: &'a Metric,
    ) -> Option<Target<'a>> {
        (metric.scope() == Scope::Combination).then_some(Target {
            account: account.id(),
            product: Some(product.id()),
            metric: metric.id(),
        })
    }

    /// A cell of a metric asked per account, taken from the taxonomy itself
    /// so it needs no check. `None` for any other metric.
    pub(crate) fn account(account: &'a Member, metric: &'a Metric) -> Option<Target<'a>> {
        (metric.scope() == Scope::Account).then_some(Target {
            account: account.id(),
            product: None,
            metric: metric.id(),
        })
    }

    /// The target, or `None` after reporting every problem in the order
    /// account, metric, product.
    pub(crate) fn check(
        taxonomy: &Taxonomy,
        account: &'a str,
        product: Option<&'a str>,
        metric: &'a str,
        problems: &mut Vec<QueryProblem>,
    ) -> Option<Target<'a>> {
        let known_account = find(
            taxonomy.accounts(),
            Member::id,
            IdKind::Account,
            account,
            problems,
        );
        let known_metric = find(
            taxonomy.metrics(),
            Metric::id,
            IdKind::Metric,
            metric,
            problems,
        );
        let fits = product_fits(
            taxonomy.products(),
            known_metric.map(Metric::scope),
            metric,
            product,
            problems,
        );
        (known_account.is_some() && fits).then_some(Target {
            account,
            product,
            metric,
        })
    }
}

/// Whether the query names a known product exactly when the metric's scope
/// needs one, after reporting why not. Without a scope, because the metric is
/// unknown, only whether the product exists is checked.
fn product_fits(
    products: &[Member],
    scope: Option<Scope>,
    metric: &str,
    product: Option<&str>,
    problems: &mut Vec<QueryProblem>,
) -> bool {
    let exists = |product, problems: &mut Vec<QueryProblem>| {
        find(products, Member::id, IdKind::Product, product, problems).is_some()
    };
    match (scope, product) {
        (None, Some(product)) => {
            exists(product, problems);
            false
        }
        (None, None) => false,
        (Some(Scope::Account), Some(product)) => {
            problems.push(QueryProblem::ProductNotAllowed {
                metric: metric.to_owned(),
                product: product.to_owned(),
            });
            false
        }
        (Some(Scope::Combination), None) => {
            problems.push(QueryProblem::ProductRequired {
                metric: metric.to_owned(),
            });
            false
        }
        (Some(Scope::Combination), Some(product)) => exists(product, problems),
        (Some(Scope::Account), None) => true,
    }
}

/// The item with this ID, or `None` after reporting it as unknown.
pub(crate) fn find<'m, T>(
    items: &'m [T],
    id_of: fn(&T) -> &str,
    kind: IdKind,
    id: &str,
    problems: &mut Vec<QueryProblem>,
) -> Option<&'m T> {
    let found = items.iter().find(|item| id_of(item) == id);
    if found.is_none() {
        problems.push(QueryProblem::UnknownId {
            kind,
            id: id.to_owned(),
        });
    }
    found
}

/// The answer for one cell. Only `resolved` has entries.
#[derive(Debug, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum CellResult {
    Resolved {
        entries: Vec<Entry>,
    },
    Unknown {
        entries: [Entry; 0],
    },
    /// The account cannot hold the product, as `eligibility_rule` says.
    Ineligible {
        entries: [Entry; 0],
        eligibility_rule: String,
    },
}

/// The metric whose `ineligible` answers every other metric of a product.
const ELIGIBILITY: &str = "eligibility";

/// One selected rule, with the keys the rule has.
#[derive(Debug, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct Entry {
    rule_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    component: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    conditions: Option<Vec<String>>,
    state: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    value: Option<Value>,
}

impl Entry {
    pub fn rule_id(&self) -> &str {
        &self.rule_id
    }

    pub fn component(&self) -> Option<&str> {
        self.component.as_deref()
    }

    pub fn conditions(&self) -> Option<&[String]> {
        self.conditions.as_deref()
    }

    pub fn state(&self) -> &str {
        &self.state
    }

    /// The recorded value, present exactly when `state` is `value`.
    pub fn value(&self) -> Option<&Value> {
        self.value.as_ref()
    }
}

/// A selected rule with its position in the listing order.
pub(crate) type Ranked<'r> = (usize, &'r Rule);

/// The rules selected for one cell, before they become a `CellResult`.
/// `Rules` is empty when the cell is unknown.
pub(crate) enum Selection<'r> {
    Rules(Vec<Ranked<'r>>),
    Ineligible(&'r Rule),
}

/// `rules` must be in listing order, so the selected rules keep it.
pub(crate) fn select<'r>(rules: &'r [Rule], query: &ValidCell<'_>) -> Selection<'r> {
    let target = query.target;
    if target.product.is_some() && target.metric != ELIGIBILITY {
        let ineligible = rules
            .iter()
            .filter(|rule| targets(rule, query, ELIGIBILITY))
            .find(|rule| matches!(&rule.outcome, Outcome::State(state) if state == "ineligible"));
        if let Some(rule) = ineligible {
            return Selection::Ineligible(rule);
        }
    }
    Selection::Rules(
        rules
            .iter()
            .enumerate()
            .filter(|(_, rule)| targets(rule, query, target.metric))
            .collect(),
    )
}

/// Whether a rule of the query's own metric applies to its cell, without
/// looking at `eligibility` first as `select` does.
pub(crate) fn has_own_rule(rules: &[Rule], query: &ValidCell<'_>) -> bool {
    rules
        .iter()
        .any(|rule| targets(rule, query, query.target.metric))
}

pub(crate) fn resolve(selection: Selection<'_>) -> CellResult {
    match selection {
        Selection::Ineligible(rule) => CellResult::Ineligible {
            entries: [],
            eligibility_rule: rule.id.clone(),
        },
        Selection::Rules(rules) if rules.is_empty() => CellResult::Unknown { entries: [] },
        Selection::Rules(rules) => CellResult::Resolved {
            entries: rules.into_iter().map(|(_, rule)| entry(rule)).collect(),
        },
    }
}

/// Whether `rule` is selected for the query's cell, asked about `metric`.
fn targets(rule: &Rule, query: &ValidCell<'_>, metric: &str) -> bool {
    let product = match (query.target.product, &rule.products) {
        (None, None) => true,
        (Some(product), Some(products)) => products.iter().any(|item| item == product),
        _ => false,
    };
    rule.metric == metric
        && rule
            .accounts
            .iter()
            .any(|account| account == query.target.account)
        && product
        && in_period(rule, query.date)
        && (query.include_pending || !rule.pending)
        && (query.include_unverified || !rule.unverified)
}

/// The start date is in the period and the end date is not.
pub(crate) fn in_period(rule: &Rule, date: Day<'_>) -> bool {
    let date = date.as_str();
    rule.effective_from.as_str() <= date
        && rule.effective_to.as_deref().is_none_or(|end| date < end)
}

fn entry(rule: &Rule) -> Entry {
    Entry {
        rule_id: rule.id.clone(),
        component: rule.component.clone(),
        conditions: rule.conditions.clone(),
        state: rule.outcome.state().to_owned(),
        value: rule.outcome.value().cloned(),
    }
}
