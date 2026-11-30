#![deny(clippy::float_arithmetic)]

mod cell_value;
mod footnote;
mod item;
mod situation;
mod table;
mod text;

pub use cell_value::{CellValue, Shown, cell_value};
pub use situation::{Situation, UnselectableSituation};
pub use table::{MarkedCell, Table, TableCell, TableQuery, table};
pub use text::{amount_text, duration_text, percent_range_text, percent_text};
