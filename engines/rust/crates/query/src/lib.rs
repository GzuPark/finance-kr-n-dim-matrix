#![deny(clippy::float_arithmetic)]

mod cell;
mod dataset;
mod day;
mod decimal;
mod diff;
mod error;
mod grid;
mod rule;
mod taxonomy;

pub use cell::{CellQuery, CellResult, Entry};
pub use dataset::{DatasetText, Matrix};
pub use decimal::Decimal;
pub use diff::{Change, ChangeKind, DiffQuery, DiffResult, DiffStatus, Side};
pub use error::{DataError, DataProblem, DateKey, IdKind, Origin, Place, QueryError, QueryProblem};
pub use grid::{
    AccountCell, CombinationCell, DiffGridQuery, GridQuery, GridResult, GridSlice,
    RuledMetricsQuery,
};
pub use taxonomy::{Member, Metric, Scope, Taxonomy};
