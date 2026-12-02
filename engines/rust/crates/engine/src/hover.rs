use serde::Serialize;

use matrix_query::{CellQuery, Taxonomy};
use matrix_view::{CellRef, SliceError, cell_value};

use crate::engine::Engine;

/// Where the pointer rests on a block, as whatever draws the cube tells it:
/// the block's cell, and the pointer in CSS pixels from the canvas's top
/// left. RUST_ENGINE.md "포트와 DI".
#[derive(Debug, Clone, PartialEq)]
pub struct HoverPoint {
    pub cell: CellRef,
    pub x: f32,
    pub y: f32,
}

/// What a scene tells of the pointer. RUST_ENGINE.md "포트와 DI".
#[derive(Debug, Clone, PartialEq)]
pub enum SceneEvent {
    /// The block the pointer rests on, or `None` once it rests on none.
    Hover(Option<HoverPoint>),
    /// The cell of a tapped block, or `None` for a tap where no block is,
    /// which clears the selection. A tap on a faint block tells nothing.
    Pick(Option<CellRef>),
}

/// A member of an axis, by its id and its taxonomy name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct Named {
    pub id: String,
    pub name: String,
}

/// The block the pointer rests on, named for a page to show. The same shape
/// as the TypeScript engine's `CubeHover`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct CubeHover {
    pub account: Named,
    /// Absent on a cell of an account metric.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub product: Option<Named>,
    pub metric: Named,
    /// The cell's one value as the 2D table writes it. Empty for a blank
    /// cell.
    pub text: String,
    /// Where the pointer is, in CSS pixels from the canvas's top left.
    pub x: f32,
    pub y: f32,
}

impl Engine {
    /// `point` named: its cell's members by their taxonomy names, an id the
    /// taxonomy lacks standing for its own name, and its one value on the
    /// state's date in the default situation, which is what the 2D table
    /// shows.
    pub fn hover(&self, point: &HoverPoint) -> Result<CubeHover, SliceError> {
        let taxonomy = self.matrix().taxonomy();
        let CellRef {
            account,
            product,
            metric,
        } = &point.cell;
        let query = CellQuery {
            date: self.state().date(),
            account,
            product: product.as_deref(),
            metric,
            include_pending: false,
            include_unverified: false,
        };
        let value = cell_value(self.matrix(), &query, None).map_err(SliceError::Query)?;
        Ok(CubeHover {
            account: named(account, find(taxonomy, Kind::Account, account)),
            product: product
                .as_ref()
                .map(|product| named(product, find(taxonomy, Kind::Product, product))),
            metric: named(metric, find(taxonomy, Kind::Metric, metric)),
            text: value.text().to_owned(),
            x: point.x,
            y: point.y,
        })
    }
}

enum Kind {
    Account,
    Product,
    Metric,
}

fn find<'t>(taxonomy: &'t Taxonomy, kind: Kind, id: &str) -> Option<&'t str> {
    match kind {
        Kind::Account => taxonomy
            .accounts()
            .iter()
            .find(|m| m.id() == id)
            .map(|m| m.name()),
        Kind::Product => taxonomy
            .products()
            .iter()
            .find(|m| m.id() == id)
            .map(|m| m.name()),
        Kind::Metric => taxonomy
            .metrics()
            .iter()
            .find(|m| m.id() == id)
            .map(|m| m.name()),
    }
}

fn named(id: &str, name: Option<&str>) -> Named {
    Named {
        id: id.to_owned(),
        name: name.unwrap_or(id).to_owned(),
    }
}
