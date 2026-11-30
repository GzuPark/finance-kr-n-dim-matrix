#![deny(clippy::float_arithmetic)]

mod dataset;
mod taxonomy;

pub use dataset::{DataError, DatasetText, Matrix};
pub use taxonomy::{Member, Taxonomy};
