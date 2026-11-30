use serde::Serialize;
use serde_json::Value;

use crate::rule::{Outcome, Rule};

/// One cell to look up, with the keys of `docs/data/QUERY.md`.
pub struct CellQuery<'a> {
    pub date: &'a str,
    pub account: &'a str,
    pub product: Option<&'a str>,
    pub metric: &'a str,
    pub include_pending: bool,
    pub include_unverified: bool,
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
    query: &CellQuery<'_>,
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
fn targets(rule: &Rule, query: &CellQuery<'_>, metric: &str) -> bool {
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
fn in_period(rule: &Rule, date: &str) -> bool {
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
