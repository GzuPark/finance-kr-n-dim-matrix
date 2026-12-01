#![deny(clippy::float_arithmetic)]

mod cell_value;
mod cube;
mod footnote;
mod item;
mod situation;
mod slice;
mod table;
mod text;

pub use cell_value::{CellValue, Shown, cell_value};
pub use cube::{
    CELL, CellRef, CubeCell, CubeModel, CubeQuery, CubeView, Focus, Frame, Header, Look, SliceRef,
    Sliceable, Tone, cube,
};
pub use situation::{Situation, UnselectableSituation};
pub use slice::{Axis, Slice, SliceError, SliceMember, SliceQuery, SliceTable, slice};
/// The declaration of the shape a `MarkedCell` serializes to.
#[cfg(feature = "ts")]
pub use table::MarkedCellShape;
pub use table::{MarkedCell, Table, TableCell, TableQuery, table};
pub use text::{amount_text, duration_text, percent_range_text, percent_text};
