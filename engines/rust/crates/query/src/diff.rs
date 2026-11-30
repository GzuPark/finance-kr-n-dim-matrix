use serde::Serialize;

use crate::cell::{CellResult, Target, ValidCell};
use crate::day::Day;
use crate::error::{DateKey, QueryError};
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
pub struct DiffResult {
    from_status: Status,
    to_status: Status,
}

impl DiffResult {
    pub(crate) fn new(from: &CellResult, to: &CellResult) -> DiffResult {
        DiffResult {
            from_status: Status::of(from),
            to_status: Status::of(to),
        }
    }
}

/// The `status` of a cell result.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Status {
    Resolved,
    Unknown,
    Ineligible,
}

impl Status {
    fn of(result: &CellResult) -> Status {
        match result {
            CellResult::Resolved { .. } => Status::Resolved,
            CellResult::Unknown { .. } => Status::Unknown,
            CellResult::Ineligible { .. } => Status::Ineligible,
        }
    }
}
