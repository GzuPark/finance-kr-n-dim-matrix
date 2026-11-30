#![deny(clippy::float_arithmetic)]

mod cell;
mod dataset;
mod error;
mod rule;
mod taxonomy;

pub use cell::{CellQuery, CellResult, Entry};
pub use dataset::{DatasetText, Matrix};
pub use error::{DataError, DataProblem, IdKind, Place};
pub use taxonomy::{Member, Taxonomy};
