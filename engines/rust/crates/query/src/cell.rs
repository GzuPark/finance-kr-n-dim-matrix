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
/// "잘못된 입력". Only `ValidCell::parse` makes one.
pub(crate) struct ValidCell<'a> {
    date: Day<'a>,
    account: &'a str,
    product: Option<&'a str>,
    metric: &'a str,
    include_pending: bool,
    include_unverified: bool,
}

impl<'a> ValidCell<'a> {
    pub(crate) fn parse(
        taxonomy: &Taxonomy,
        query: &CellQuery<'a>,
    ) -> Result<ValidCell<'a>, QueryError> {
        let mut problems = Vec::new();
        let date = Day::parse(query.date);
        if date.is_none() {
            problems.push(QueryProblem::InvalidDate {
                key: DateKey::Date,
                date: query.date.to_owned(),
            });
        }
        let account = find(
            taxonomy.accounts(),
            Member::id,
            IdKind::Account,
            query.account,
            &mut problems,
        );
        let metric = find(
            taxonomy.metrics(),
            Metric::id,
            IdKind::Metric,
            query.metric,
            &mut problems,
        );
        let fits = product_fits(
            taxonomy.products(),
            metric.map(Metric::scope),
            query,
            &mut problems,
        );
        let (Some(date), Some(_), true) = (date, account, fits) else {
            return Err(QueryError::new(problems));
        };
        Ok(ValidCell {
            date,
            account: query.account,
            product: query.product,
            metric: query.metric,
            include_pending: query.include_pending,
            include_unverified: query.include_unverified,
        })
    }
}

/// Whether the query names a known product exactly when the metric's scope
/// needs one, after reporting why not. Without a scope, because the metric is
/// unknown, only whether the product exists is checked.
fn product_fits(
    products: &[Member],
    scope: Option<Scope>,
    query: &CellQuery<'_>,
    problems: &mut Vec<QueryProblem>,
) -> bool {
    let exists = |product, problems: &mut Vec<QueryProblem>| {
        find(products, Member::id, IdKind::Product, product, problems).is_some()
    };
    match (scope, query.product) {
        (None, Some(product)) => {
            exists(product, problems);
            false
        }
        (None, None) => false,
        (Some(Scope::Account), Some(product)) => {
            problems.push(QueryProblem::ProductNotAllowed {
                metric: query.metric.to_owned(),
                product: product.to_owned(),
            });
            false
        }
        (Some(Scope::Combination), None) => {
            problems.push(QueryProblem::ProductRequired {
                metric: query.metric.to_owned(),
            });
            false
        }
        (Some(Scope::Combination), Some(product)) => exists(product, problems),
        (Some(Scope::Account), None) => true,
    }
}

/// The item with this ID, or `None` after reporting it as unknown.
fn find<'m, T>(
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
pub struct Entry {
    rule_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    component: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    conditions: Option<Vec<String>>,
    state: String,
    #[serde(skip_serializing_if = "Option::is_none")]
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

pub(crate) fn resolve<'a>(
    rules: impl Iterator<Item = &'a Rule> + Clone,
    query: &ValidCell<'_>,
) -> CellResult {
    if query.product.is_some() && query.metric != ELIGIBILITY {
        let ineligible = rules
            .clone()
            .filter(|rule| targets(rule, query, ELIGIBILITY))
            .find(|rule| matches!(&rule.outcome, Outcome::State(state) if state == "ineligible"));
        if let Some(rule) = ineligible {
            return CellResult::Ineligible {
                entries: [],
                eligibility_rule: rule.id.clone(),
            };
        }
    }
    let entries: Vec<Entry> = rules
        .filter(|rule| targets(rule, query, query.metric))
        .map(entry)
        .collect();
    if entries.is_empty() {
        CellResult::Unknown { entries: [] }
    } else {
        CellResult::Resolved { entries }
    }
}

/// Whether `rule` is selected for the query's cell, asked about `metric`.
fn targets(rule: &Rule, query: &ValidCell<'_>, metric: &str) -> bool {
    let product = match (query.product, &rule.products) {
        (None, None) => true,
        (Some(product), Some(products)) => products.iter().any(|item| item == product),
        _ => false,
    };
    rule.metric == metric
        && rule.accounts.iter().any(|account| account == query.account)
        && product
        && in_period(rule, query.date)
        && (query.include_pending || !rule.pending)
        && (query.include_unverified || !rule.unverified)
}

/// The start date is in the period and the end date is not.
fn in_period(rule: &Rule, date: Day<'_>) -> bool {
    let date = date.as_str();
    rule.effective_from.as_str() <= date
        && rule.effective_to.as_deref().is_none_or(|end| date < end)
}

fn entry(rule: &Rule) -> Entry {
    let (state, value) = match &rule.outcome {
        Outcome::Value(value) => ("value".to_owned(), Some(value.clone())),
        Outcome::State(state) => (state.clone(), None),
    };
    Entry {
        rule_id: rule.id.clone(),
        component: rule.component.clone(),
        conditions: rule.conditions.clone(),
        state,
        value,
    }
}
