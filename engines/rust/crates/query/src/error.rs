use std::fmt;

/// Data that could not be merged. Holds every problem found, never none.
#[derive(Debug)]
pub struct DataError {
    problems: Vec<DataProblem>,
}

impl DataError {
    pub(crate) fn new(problems: Vec<DataProblem>) -> DataError {
        DataError { problems }
    }

    pub fn problems(&self) -> &[DataProblem] {
        &self.problems
    }
}

impl fmt::Display for DataError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        let lines: Vec<String> = self.problems.iter().map(ToString::to_string).collect();
        formatter.write_str(&lines.join("\n"))
    }
}

impl std::error::Error for DataError {}

/// Which input a problem came from: the taxonomy, the sources, or the rule
/// file the caller gave `label`. The TypeScript engine's `Origin`.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub enum Origin {
    Taxonomy,
    Sources,
    Rules { label: String },
}

impl fmt::Display for Origin {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Origin::Taxonomy => formatter.write_str("taxonomy"),
            Origin::Sources => formatter.write_str("sources"),
            Origin::Rules { label } => formatter.write_str(label),
        }
    }
}

/// One problem, with the input it came from.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DataProblem {
    InvalidJson {
        origin: Origin,
        message: String,
    },
    UnsupportedVersion {
        origin: Origin,
    },
    MalformedFile {
        origin: Origin,
        place: Place,
    },
    /// The same ID more than once within one kind. `origins` has one entry
    /// per occurrence, so an ID repeated inside one file names it twice.
    DuplicateId {
        kind: IdKind,
        id: String,
        origins: Vec<Origin>,
    },
    UnknownComponent {
        origin: Origin,
        rule: String,
        component: String,
    },
    /// A rate the engine cannot compute with exactly: more places than it
    /// keeps, too large to hold, or not written as a rate.
    UnsupportedRate {
        origin: Origin,
        rule: String,
    },
    /// Rates that could answer one cell together add up to more than the
    /// engine computes with exactly. `product` is `None` for a metric asked
    /// per account.
    UnsupportedRateSum {
        account: String,
        product: Option<String>,
        metric: String,
    },
}

impl fmt::Display for DataProblem {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            DataProblem::InvalidJson { origin, message } => {
                write!(formatter, "{origin}: not JSON: {message}")
            }
            DataProblem::UnsupportedVersion { origin } => {
                write!(formatter, "{origin}: schema_version is not 1")
            }
            DataProblem::MalformedFile { origin, place } => match place {
                Place::File => write!(formatter, "{origin}: not an object"),
                Place::List { key } => write!(formatter, "{origin}: {key} is not a list"),
                Place::Item { key, index } => {
                    write!(formatter, "{origin}: {key}[{index}] cannot be read")
                }
            },
            DataProblem::DuplicateId { kind, id, origins } => {
                let origins: Vec<String> = origins.iter().map(ToString::to_string).collect();
                write!(
                    formatter,
                    "{}: {kind} id {id} appears more than once",
                    origins.join(", ")
                )
            }
            DataProblem::UnknownComponent {
                origin,
                rule,
                component,
            } => write!(
                formatter,
                "{origin}: rule {rule} uses component {component}, which the taxonomy lacks"
            ),
            DataProblem::UnsupportedRate { origin, rule } => write!(
                formatter,
                "{origin}: rule {rule} has a rate the engine cannot compute exactly"
            ),
            DataProblem::UnsupportedRateSum {
                account,
                product,
                metric,
            } => {
                let product = product
                    .as_ref()
                    .map(|product| format!(", product {product}"))
                    .unwrap_or_default();
                write!(
                    formatter,
                    "rates of account {account}{product}, metric {metric} add up to more than the engine computes exactly"
                )
            }
        }
    }
}

/// Where in a file a malformed part is.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Place {
    File,
    List {
        key: String,
    },
    /// The first unreadable item of the list. Later items are not reported.
    Item {
        key: String,
        index: usize,
    },
}

/// The kind of ID that must not repeat. Rule IDs must not repeat across files.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum IdKind {
    Account,
    Product,
    Metric,
    Component,
    Source,
    Rule,
}

impl fmt::Display for IdKind {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(match self {
            IdKind::Account => "account",
            IdKind::Product => "product",
            IdKind::Metric => "metric",
            IdKind::Component => "component",
            IdKind::Source => "source",
            IdKind::Rule => "rule",
        })
    }
}

/// A query the caller can fix. Holds every problem found, never none.
#[derive(Debug)]
pub struct QueryError {
    problems: Vec<QueryProblem>,
}

impl QueryError {
    /// Called only after a check pushed at least one problem.
    pub(crate) fn new(problems: Vec<QueryProblem>) -> QueryError {
        QueryError { problems }
    }

    pub fn problems(&self) -> &[QueryProblem] {
        &self.problems
    }
}

impl fmt::Display for QueryError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        let lines: Vec<String> = self.problems.iter().map(ToString::to_string).collect();
        formatter.write_str(&lines.join("\n"))
    }
}

impl std::error::Error for QueryError {}

/// One mistake in a query, with the input it is about.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum QueryProblem {
    /// The date under `key` is not a real calendar day written `YYYY-MM-DD`.
    InvalidDate { key: DateKey, date: String },
    /// The data has no account, product, or metric with this ID.
    UnknownId { kind: IdKind, id: String },
    /// A product was given for a metric asked per account.
    ProductNotAllowed { metric: String, product: String },
    /// No product was given for a metric asked per account and product.
    ProductRequired { metric: String },
}

impl fmt::Display for QueryProblem {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            QueryProblem::InvalidDate { key, date } => {
                write!(
                    formatter,
                    "{key} {} is not a calendar day in YYYY-MM-DD",
                    quoted(date)
                )
            }
            QueryProblem::UnknownId { kind, id } => {
                write!(formatter, "{kind} {} does not exist", quoted(id))
            }
            QueryProblem::ProductNotAllowed { metric, product } => write!(
                formatter,
                "metric {metric} is per account, so a product ({}) cannot be given",
                quoted(product)
            ),
            QueryProblem::ProductRequired { metric } => write!(
                formatter,
                "metric {metric} is per product, so a product is required"
            ),
        }
    }
}

/// The query key a date was given under.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DateKey {
    Date,
    From,
    To,
}

impl fmt::Display for DateKey {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(match self {
            DateKey::Date => "date",
            DateKey::From => "from",
            DateKey::To => "to",
        })
    }
}

/// The text as a JSON string, quoted and escaped as `JSON.stringify` does, so
/// both engines word a problem alike.
fn quoted(text: &str) -> String {
    serde_json::Value::String(text.to_owned()).to_string()
}
