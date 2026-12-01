use std::collections::HashMap;

use matrix_query::{CellResult, GridQuery, Matrix, QueryError, RuledMetricsQuery};

use crate::cell_value::{CellValue, Kind, value_of};
use crate::item::ShownState;
use crate::slice::{Axis, Shape};

/// The grid the cube shows: the date, the accounts put in, and whether
/// pending rules count.
#[derive(Debug, Clone, Copy)]
pub struct CubeQuery<'a> {
    pub date: &'a str,
    /// The accounts to put in. `None` selects the default accounts.
    pub accounts: Option<&'a [&'a str]>,
    pub include_pending: bool,
}

/// Where and how to draw every cell of the whole cube. DISPLAY.md "3D 큐브".
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CubeModel {
    accounts: Vec<String>,
    cells: Vec<CubeCell>,
    sliceable: Sliceable,
}

/// The IDs a slice can be taken at, per axis. Every list of slices to choose
/// from reads this one.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Sliceable {
    account: Vec<String>,
    product: Vec<String>,
    metric: Vec<String>,
}

impl Sliceable {
    fn of(shape: &Shape<'_>) -> Sliceable {
        let ids = |axis, ids: &[&str]| {
            ids.iter()
                .filter(|id| shape.has_slice(axis, id))
                .map(|id| (*id).to_owned())
                .collect()
        };
        Sliceable {
            account: ids(Axis::Account, &shape.accounts),
            product: ids(Axis::Product, &shape.products),
            metric: ids(
                Axis::Metric,
                &[&shape.combination[..], &shape.plate[..]].concat(),
            ),
        }
    }

    /// In taxonomy order. The metrics of the cube come first and then those
    /// asked per account.
    pub fn ids(&self, axis: Axis) -> &[String] {
        match axis {
            Axis::Account => &self.account,
            Axis::Product => &self.product,
            Axis::Metric => &self.metric,
        }
    }
}

/// One cell of the cube, in the order account, product, metric.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CubeCell {
    account: String,
    product: String,
    metric: String,
    at: [i32; 3],
    look: Look,
}

/// What a cell is drawn as. An empty cell draws nothing, so it has no tone.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Look {
    Empty,
    Block(Tone),
}

/// The name of a block's colour. The renderer holds the colours.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Tone {
    Value,
    Exempt,
    Deferred,
    Allowed,
    /// A value only proposals give, whatever the value is.
    Pending,
}

impl Look {
    /// DISPLAY.md "칸의 모양과 색": what each value of the 2D table becomes.
    /// The matches name every kind, so a new kind does not compile until it
    /// has a look here.
    fn of(value: &CellValue) -> Look {
        let CellValue::Shown(shown) = value else {
            return Look::Empty;
        };
        let tone = match shown.kind {
            Kind::NotApplicable => None,
            Kind::State(state) => match state {
                ShownState::Exempt => Some(Tone::Exempt),
                ShownState::Deferred => Some(Tone::Deferred),
                ShownState::Allowed => Some(Tone::Allowed),
                ShownState::Unlimited | ShownState::NoEnrollmentRequirement => Some(Tone::Value),
                ShownState::Ineligible => None,
            },
            Kind::Amount(_) | Kind::Duration(_) | Kind::Requirement | Kind::Rate { .. } => {
                Some(Tone::Value)
            }
        };
        let pending = value.pending();
        tone.map_or(Look::Empty, |tone| {
            Look::Block(if pending { Tone::Pending } else { tone })
        })
    }
}

impl CubeModel {
    /// The accounts in the cube, in taxonomy order.
    pub fn accounts(&self) -> &[String] {
        &self.accounts
    }

    pub fn cells(&self) -> &[CubeCell] {
        &self.cells
    }

    pub fn sliceable(&self) -> &Sliceable {
        &self.sliceable
    }
}

impl CubeCell {
    pub fn account(&self) -> &str {
        &self.account
    }

    pub fn product(&self) -> &str {
        &self.product
    }

    pub fn metric(&self) -> &str {
        &self.metric
    }

    /// The centre of the cell in quarter cells from the centre of the cube,
    /// so it stays an exact integer: a quarter of it is the position in
    /// cells. `x`
    /// runs along accounts left to right, `y` along products top to bottom
    /// going down, and `z` along metrics going forward.
    pub fn at(&self) -> [i32; 3] {
        self.at
    }

    pub fn look(&self) -> Look {
        self.look
    }
}

/// The whole cube: every account put in by every product by every metric
/// some rule of its own answers, in the default assumption. Metrics asked per account have no place on
/// the product axis, so the whole cube leaves them out.
pub fn cube(matrix: &Matrix, query: &CubeQuery<'_>) -> Result<CubeModel, QueryError> {
    let grid = matrix.grid(&GridQuery {
        date: query.date,
        accounts: query.accounts,
        slice: None,
        include_pending: query.include_pending,
        include_unverified: false,
    })?;
    let ruled = matrix.ruled_metrics(&RuledMetricsQuery {
        date: query.date,
        accounts: query.accounts,
        include_pending: query.include_pending,
        include_unverified: false,
    })?;
    let shape = Shape::new(matrix.taxonomy(), grid.accounts(), &ruled);
    let accounts = grid.accounts();
    let products = &shape.products;
    // Metrics asked per account have no place on the product axis.
    let metrics = &shape.combination;
    let answers: HashMap<(&str, &str, &str), &CellResult> = grid
        .combination()
        .iter()
        .map(|cell| {
            (
                (cell.account(), cell.product(), cell.metric()),
                cell.result(),
            )
        })
        .collect();
    let mut cells = Vec::with_capacity(accounts.len() * products.len() * metrics.len());
    for (account_index, account) in accounts.iter().enumerate() {
        for (product_index, product) in products.iter().enumerate() {
            for (metric_index, metric) in metrics.iter().enumerate() {
                let answer = answers.get(&(account.as_str(), *product, *metric));
                debug_assert!(answer.is_some(), "the grid answers every cell of the cube");
                let value =
                    answer.map_or(CellValue::Blank, |answer| value_of(matrix, answer, None));
                cells.push(CubeCell {
                    account: account.clone(),
                    product: (*product).to_owned(),
                    metric: (*metric).to_owned(),
                    at: [
                        offset(account_index, accounts.len()),
                        -offset(product_index, products.len()),
                        offset(metric_index, metrics.len()),
                    ],
                    look: Look::of(&value),
                });
            }
        }
    }
    Ok(CubeModel {
        accounts: accounts.to_vec(),
        cells,
        sliceable: Sliceable::of(&shape),
    })
}

/// Quarter cells in a cell.
const CELL: i32 = 4;

/// The centre of the `index`-th of `count` cells in a row, in quarter cells
/// from the middle of the row: `2 × (2 × index − (count − 1))`.
fn offset(index: usize, count: usize) -> i32 {
    let whole = |value: usize| i32::try_from(value).unwrap_or(i32::MAX);
    whole(index)
        .saturating_mul(2)
        .saturating_sub(whole(count).saturating_sub(1))
        .saturating_mul(CELL / 2)
}
