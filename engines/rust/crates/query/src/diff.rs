use serde::Serialize;
use serde_json::Value;

use crate::cell::{Ranked, Selection, Target, ValidCell};
use crate::day::Day;
use crate::error::{DateKey, QueryError};
use crate::rule::Rule;
use crate::taxonomy::Taxonomy;

/// One cell on two dates, with the keys of `docs/data/QUERY.md` "두 날짜 비교".
/// `from` may be later than or equal to `to`.
pub struct DiffQuery<'a> {
    pub from: &'a str,
    pub to: &'a str,
    pub account: &'a str,
    pub product: Option<&'a str>,
    pub metric: &'a str,
    pub include_pending: bool,
    pub include_unverified: bool,
}

/// The checks of a cell query, with `from` and `to` in place of `date`.
pub(crate) fn parse<'a>(
    taxonomy: &Taxonomy,
    query: &DiffQuery<'a>,
) -> Result<(ValidCell<'a>, ValidCell<'a>), QueryError> {
    let mut problems = Vec::new();
    let from = Day::check(DateKey::From, query.from, &mut problems);
    let to = Day::check(DateKey::To, query.to, &mut problems);
    let target = Target::check(
        taxonomy,
        query.account,
        query.product,
        query.metric,
        &mut problems,
    );
    let (Some(from), Some(to), Some(target)) = (from, to, target) else {
        return Err(QueryError::new(problems));
    };
    let on = |date| {
        ValidCell::on(
            date,
            target,
            query.include_pending,
            query.include_unverified,
        )
    };
    Ok((on(from), on(to)))
}

/// How one cell differs between `from` and `to`.
#[derive(Debug, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct DiffResult {
    from_status: DiffStatus,
    to_status: DiffStatus,
    changes: Vec<Change>,
}

impl DiffResult {
    pub(crate) fn new(from: Selection<'_>, to: Selection<'_>) -> DiffResult {
        DiffResult {
            from_status: DiffStatus::of(&from),
            to_status: DiffStatus::of(&to),
            changes: changes(rules(from), rules(to)),
        }
    }
}

/// The `status` of a cell result.
#[derive(Debug, Clone, Copy, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "snake_case")]
pub enum DiffStatus {
    Resolved,
    Unknown,
    Ineligible,
}

impl DiffStatus {
    fn of(selection: &Selection<'_>) -> DiffStatus {
        match selection {
            Selection::Rules(rules) if rules.is_empty() => DiffStatus::Unknown,
            Selection::Rules(_) => DiffStatus::Resolved,
            Selection::Ineligible(_) => DiffStatus::Ineligible,
        }
    }
}

/// The entries of a cell: none unless it is resolved.
fn rules(selection: Selection<'_>) -> Vec<Ranked<'_>> {
    match selection {
        Selection::Rules(rules) => rules,
        Selection::Ineligible(_) => Vec::new(),
    }
}

/// One pair that changed, with its component and conditions.
#[derive(Debug, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct Change {
    #[serde(flatten)]
    kind: ChangeKind,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    component: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    conditions: Option<Vec<String>>,
}

/// Each kind has exactly the sides it is about.
#[derive(Debug, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum ChangeKind {
    Added { to: Side },
    Removed { from: Side },
    StateChanged { from: Side, to: Side },
    ValueChanged { from: Side, to: Side },
}

/// One rule of a pair.
#[derive(Debug, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct Side {
    rule_id: String,
    state: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    value: Option<Value>,
}

impl Side {
    fn of(rule: &Rule) -> Side {
        Side {
            rule_id: rule.id.clone(),
            state: rule.outcome.state().to_owned(),
            value: rule.outcome.value().cloned(),
        }
    }
}

/// Pairs each `to` rule with an unpaired `from` rule of the same pair, and
/// lists the changes by the `to` rule, or by the `from` rule when there is none.
fn changes(from: Vec<Ranked<'_>>, to: Vec<Ranked<'_>>) -> Vec<Change> {
    let mut unpaired = from;
    let mut found: Vec<(usize, Change)> = Vec::new();
    for (rank, after) in to {
        let before = unpaired
            .iter()
            .position(|(_, before)| same_pair(before, after))
            .map(|index| unpaired.remove(index).1);
        let kind = match before {
            None => Some(ChangeKind::Added {
                to: Side::of(after),
            }),
            Some(before) => changed(before, after),
        };
        found.extend(kind.map(|kind| (rank, change(kind, after))));
    }
    found.extend(unpaired.into_iter().map(|(rank, before)| {
        let kind = ChangeKind::Removed {
            from: Side::of(before),
        };
        (rank, change(kind, before))
    }));
    found.sort_by_key(|(rank, _)| *rank);
    found.into_iter().map(|(_, change)| change).collect()
}

/// The same component, the same conditions in the same order, and both
/// current or both pending.
fn same_pair(left: &Rule, right: &Rule) -> bool {
    left.component == right.component
        && left.conditions == right.conditions
        && left.pending == right.pending
}

fn changed(before: &Rule, after: &Rule) -> Option<ChangeKind> {
    let (from, to) = (Side::of(before), Side::of(after));
    if from.state != to.state {
        Some(ChangeKind::StateChanged { from, to })
    } else if !same_value(from.value.as_ref(), to.value.as_ref()) {
        Some(ChangeKind::ValueChanged { from, to })
    } else {
        None
    }
}

fn change(kind: ChangeKind, rule: &Rule) -> Change {
    Change {
        kind,
        component: rule.component.clone(),
        conditions: rule.conditions.clone(),
    }
}

/// Text compares as written. A number compares by its value, so an amount or a
/// duration written `1000` and `1000.0` is the same.
fn same_value(left: Option<&Value>, right: Option<&Value>) -> bool {
    match (left, right) {
        (Some(Value::Number(left)), Some(Value::Number(right))) => {
            match (left.as_u64(), right.as_u64()) {
                (Some(left), Some(right)) => left == right,
                _ => left.as_f64() == right.as_f64(),
            }
        }
        (Some(Value::Array(left)), Some(Value::Array(right))) => {
            left.len() == right.len()
                && left
                    .iter()
                    .zip(right)
                    .all(|(left, right)| same_value(Some(left), Some(right)))
        }
        (Some(Value::Object(left)), Some(Value::Object(right))) => {
            left.len() == right.len()
                && left
                    .iter()
                    .all(|(key, value)| same_value(Some(value), right.get(key)))
        }
        _ => left == right,
    }
}
