use matrix_query::{GridQuery, Matrix, QueryError, RuledMetricsQuery, Scope};

use crate::cell_value::{CellValue, Kind, value_of};
use crate::item::ShownState;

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

    /// The centre of the cell in half cells from the centre of the cube, so
    /// it stays an exact integer: half of it is the position in cells. `x`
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
    let taxonomy = matrix.taxonomy();
    let metrics: Vec<&str> = taxonomy
        .metrics()
        .iter()
        .filter(|metric| metric.scope() == Scope::Combination && ruled.contains(&metric.id()))
        .map(|metric| metric.id())
        .collect();
    let products: Vec<&str> = taxonomy
        .products()
        .iter()
        .map(|product| product.id())
        .collect();
    let accounts = grid.accounts();
    let place = |ids: &[&str], id: &str| {
        let index = ids
            .iter()
            .position(|known| *known == id)
            .unwrap_or_default();
        offset(index, ids.len())
    };
    let account_ids: Vec<&str> = accounts.iter().map(String::as_str).collect();
    let cells = grid
        .combination()
        .iter()
        .filter(|cell| metrics.contains(&cell.metric()))
        .map(|cell| CubeCell {
            account: cell.account().to_owned(),
            product: cell.product().to_owned(),
            metric: cell.metric().to_owned(),
            at: [
                place(&account_ids, cell.account()),
                -place(&products, cell.product()),
                place(&metrics, cell.metric()),
            ],
            look: Look::of(&value_of(matrix, cell.result(), None)),
        })
        .collect();
    Ok(CubeModel {
        accounts: accounts.to_vec(),
        cells,
    })
}

/// The centre of the `index`-th of `count` cells in a row, in half cells
/// from the middle of the row: `2 × index − (count − 1)`.
fn offset(index: usize, count: usize) -> i32 {
    let whole = |value: usize| i32::try_from(value).unwrap_or(i32::MAX);
    whole(index)
        .saturating_mul(2)
        .saturating_sub(whole(count).saturating_sub(1))
}
