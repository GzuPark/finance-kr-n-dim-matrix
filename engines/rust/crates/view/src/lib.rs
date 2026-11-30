#![deny(clippy::float_arithmetic)]

mod situation;
mod text;

pub use situation::{Situation, UnselectableSituation};
pub use text::{amount_text, duration_text, percent_range_text, percent_text};
