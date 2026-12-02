use matrix_query::{DataProblem, Origin, Place, QueryError, QueryProblem};
use wasm_bindgen::prelude::wasm_bindgen;

use crate::argument::Invalid;
use crate::js::to_js;
use crate::number::UnsupportedNumber;
use serde::Serialize;
use ts_rs::TS;
use wasm_bindgen::JsValue;

/// Where a problem of the data is, as the TypeScript engine names it: the
/// taxonomy, the sources, or a rule file by the label the caller gave it.
#[derive(Serialize, TS)]
#[serde(tag = "input", rename_all = "snake_case")]
#[ts(rename = "Origin")]
pub(crate) enum OriginView<'a> {
    Taxonomy,
    Sources,
    Rules { label: &'a str },
}

impl<'a> OriginView<'a> {
    fn of(origin: &'a Origin) -> OriginView<'a> {
        match origin {
            Origin::Taxonomy => OriginView::Taxonomy,
            Origin::Sources => OriginView::Sources,
            Origin::Rules { label } => OriginView::Rules { label },
        }
    }
}

/// A problem of a `DataError` as JS sees it: a `code`, the fields of that
/// code, and the `message` of the problem.
#[derive(Serialize, TS)]
#[serde(tag = "code", rename_all = "snake_case")]
#[ts(rename = "DataProblem")]
pub(crate) enum DataProblemView<'a> {
    InvalidJson {
        origin: OriginView<'a>,
        message: String,
    },
    UnsupportedVersion {
        origin: OriginView<'a>,
        message: String,
    },
    MalformedFile {
        origin: OriginView<'a>,
        #[serde(skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        key: Option<&'a str>,
        #[serde(skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        index: Option<usize>,
        message: String,
    },
    DuplicateId {
        kind: String,
        id: &'a str,
        origins: Vec<OriginView<'a>>,
        message: String,
    },
    UnknownComponent {
        origin: OriginView<'a>,
        rule: &'a str,
        component: &'a str,
        message: String,
    },
    UnsupportedRate {
        origin: OriginView<'a>,
        rule: &'a str,
        message: String,
    },
    /// Found by `matrix-wasm`: a number in a rule value that JS cannot hold
    /// exactly.
    UnsupportedNumber {
        origin: OriginView<'a>,
        rule: &'a str,
        message: String,
    },
    UnsupportedRateSum {
        account: &'a str,
        #[serde(skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        product: Option<&'a str>,
        metric: &'a str,
        message: String,
    },
}

impl<'a> DataProblemView<'a> {
    fn of(problem: &'a DataProblem) -> DataProblemView<'a> {
        let message = problem.to_string();
        match problem {
            DataProblem::InvalidJson { origin, .. } => DataProblemView::InvalidJson {
                origin: OriginView::of(origin),
                message,
            },
            DataProblem::UnsupportedVersion { origin } => DataProblemView::UnsupportedVersion {
                origin: OriginView::of(origin),
                message,
            },
            DataProblem::MalformedFile { origin, place } => {
                let (key, index) = match place {
                    Place::File => (None, None),
                    Place::List { key } => (Some(key.as_str()), None),
                    Place::Item { key, index } => (Some(key.as_str()), Some(*index)),
                };
                DataProblemView::MalformedFile {
                    origin: OriginView::of(origin),
                    key,
                    index,
                    message,
                }
            }
            DataProblem::DuplicateId { kind, id, origins } => DataProblemView::DuplicateId {
                kind: kind.to_string(),
                id,
                origins: origins.iter().map(OriginView::of).collect(),
                message,
            },
            DataProblem::UnknownComponent {
                origin,
                rule,
                component,
            } => DataProblemView::UnknownComponent {
                origin: OriginView::of(origin),
                rule,
                component,
                message,
            },
            DataProblem::UnsupportedRate { origin, rule } => DataProblemView::UnsupportedRate {
                origin: OriginView::of(origin),
                rule,
                message,
            },
            DataProblem::UnsupportedRateSum {
                account,
                product,
                metric,
            } => DataProblemView::UnsupportedRateSum {
                account,
                product: product.as_deref(),
                metric,
                message,
            },
        }
    }
}

/// A problem of a `QueryError` as JS sees it.
#[derive(Serialize, TS)]
#[serde(tag = "code", rename_all = "snake_case")]
#[ts(rename = "QueryProblem")]
pub(crate) enum QueryProblemView<'a> {
    InvalidDate {
        key: String,
        date: &'a str,
        message: String,
    },
    UnknownId {
        kind: String,
        id: &'a str,
        message: String,
    },
    ProductNotAllowed {
        metric: &'a str,
        product: &'a str,
        message: String,
    },
    ProductRequired {
        metric: &'a str,
        message: String,
    },
    InvalidArgument {
        key: &'a str,
        expected: &'a str,
        message: String,
    },
    /// A call on an engine already disposed.
    #[cfg_attr(not(feature = "cube"), allow(dead_code))]
    Disposed {
        message: String,
    },
    /// A slice the cube has no cells for.
    NotInCube {
        axis: &'a str,
        id: &'a str,
        message: String,
    },
    /// A selection the cube cannot pick.
    #[cfg_attr(not(feature = "cube"), allow(dead_code))]
    NotSelectable {
        account: &'a str,
        #[serde(skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        product: Option<&'a str>,
        metric: &'a str,
        message: String,
    },
}

impl<'a> QueryProblemView<'a> {
    fn of(problem: &'a QueryProblem) -> QueryProblemView<'a> {
        let message = problem.to_string();
        match problem {
            QueryProblem::InvalidDate { key, date } => QueryProblemView::InvalidDate {
                key: key.to_string(),
                date,
                message,
            },
            QueryProblem::UnknownId { kind, id } => QueryProblemView::UnknownId {
                kind: kind.to_string(),
                id,
                message,
            },
            QueryProblem::ProductNotAllowed { metric, product } => {
                QueryProblemView::ProductNotAllowed {
                    metric,
                    product,
                    message,
                }
            }
            QueryProblem::ProductRequired { metric } => {
                QueryProblemView::ProductRequired { metric, message }
            }
        }
    }
}

/// The JS `Error` named `DataError` that holds every problem the merge
/// found and then every unsupported number.
pub(crate) fn data_error(merge: &[DataProblem], numbers: &[UnsupportedNumber]) -> JsValue {
    let mut problems: Vec<DataProblemView<'_>> = merge.iter().map(DataProblemView::of).collect();
    problems.extend(
        numbers
            .iter()
            .map(|number| DataProblemView::UnsupportedNumber {
                origin: OriginView::Rules {
                    label: &number.label,
                },
                rule: &number.rule,
                message: format!(
                    "{}: rule {} has a number JS cannot hold exactly",
                    number.label, number.rule
                ),
            }),
    );
    data(&problems)
}

/// The JS `Error` named `QueryError` that holds every problem of `error`.
pub(crate) fn query_error(error: &QueryError) -> JsValue {
    let problems: Vec<QueryProblemView<'_>> =
        error.problems().iter().map(QueryProblemView::of).collect();
    query(&problems)
}

/// The JS `Error` named `QueryError` for a call on a disposed engine.
#[cfg(feature = "cube")]
pub(crate) fn disposed() -> JsValue {
    let message = "the engine is disposed".to_owned();
    query(&[QueryProblemView::Disposed { message }])
}

/// The JS `Error` for a slice the cube lacks or a query the caller can fix.
pub(crate) fn slice_error(error: &matrix_view::SliceError) -> JsValue {
    match error {
        matrix_view::SliceError::Query(error) => query_error(error),
        matrix_view::SliceError::NotInCube { axis, id } => {
            let problems = [QueryProblemView::NotInCube {
                axis: axis.id(),
                id,
                message: error.to_string(),
            }];
            query(&problems)
        }
        matrix_view::SliceError::NotSelectable(cell) => {
            let problems = [QueryProblemView::NotSelectable {
                account: &cell.account,
                product: cell.product.as_deref(),
                metric: &cell.metric,
                message: error.to_string(),
            }];
            query(&problems)
        }
    }
}

/// The JS `Error` named `QueryError` that holds every key of the wrong type.
pub(crate) fn invalid(invalid: &[Invalid]) -> JsValue {
    let messages: Vec<String> = invalid
        .iter()
        .map(|one| {
            let expected = one.expected;
            format!(
                "{} must be {} {}",
                one.key,
                expected.article(),
                expected.name()
            )
        })
        .collect();
    let problems: Vec<QueryProblemView<'_>> = invalid
        .iter()
        .zip(messages)
        .map(|(one, message)| QueryProblemView::InvalidArgument {
            key: one.key,
            expected: one.expected.name(),
            message,
        })
        .collect();
    query(&problems)
}

#[wasm_bindgen(module = "/js/errors.js")]
extern "C" {
    type DataErrorClass;
    #[wasm_bindgen(constructor, js_class = "DataError")]
    fn new(problems: JsValue) -> DataErrorClass;

    type QueryErrorClass;
    #[wasm_bindgen(constructor, js_class = "QueryError")]
    fn new(problems: JsValue) -> QueryErrorClass;
}

/// A `DataError` of the class the entry exports, so `instanceof` holds.
fn data(problems: &impl Serialize) -> JsValue {
    DataErrorClass::new(to_js(problems).unwrap_or(JsValue::UNDEFINED)).into()
}

/// A `QueryError` of the class the entry exports.
fn query(problems: &impl Serialize) -> JsValue {
    QueryErrorClass::new(to_js(problems).unwrap_or(JsValue::UNDEFINED)).into()
}
