#![deny(clippy::float_arithmetic)]

mod dataset;
mod error;
mod taxonomy;

pub use dataset::{DatasetText, Matrix};
pub use error::{DataError, DataProblem, Place};
pub use taxonomy::{Member, Taxonomy};
