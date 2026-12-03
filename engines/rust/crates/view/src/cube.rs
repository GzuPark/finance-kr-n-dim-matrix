use std::collections::HashMap;

use matrix_query::{CellResult, GridQuery, Matrix, RuledMetricsQuery};
use serde::Serialize;

use crate::cell_value::{CellValue, Kind, value_of};
use crate::item::ShownState;
use crate::slice::{Axis, Shape, SliceError, name_of};
use crate::table::{MarkedCell, number};

/// The grid the cube shows: the date, the accounts put in, what part of the
/// cube is looked at, and whether pending rules count.
#[derive(Debug, Clone, Copy)]
pub struct CubeQuery<'a> {
    pub date: &'a str,
    /// The accounts to put in. `None` selects the default accounts.
    pub accounts: Option<&'a [&'a str]>,
    pub view: &'a CubeView,
    /// The cell to mark selected. One the cube cannot pick is
    /// `SliceError::NotSelectable`.
    pub selection: Option<&'a CellRef>,
    pub include_pending: bool,
}

/// What part of the cube is looked at. One value, so a front view without a
/// slice cannot be written.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(tag = "mode", rename_all = "snake_case")]
pub enum CubeView {
    Full,
    Slice(SliceRef),
    Front(SliceRef),
}

/// A slice of the cube: an axis and an ID of it, always together.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(tag = "axis", content = "id", rename_all = "snake_case")]
pub enum SliceRef {
    Account(String),
    Product(String),
    Metric(String),
}

impl SliceRef {
    pub fn axis(&self) -> Axis {
        match self {
            SliceRef::Account(_) => Axis::Account,
            SliceRef::Product(_) => Axis::Product,
            SliceRef::Metric(_) => Axis::Metric,
        }
    }

    pub fn id(&self) -> &str {
        match self {
            SliceRef::Account(id) | SliceRef::Product(id) | SliceRef::Metric(id) => id,
        }
    }
}

/// A cell by its coordinates: an account, a product unless the metric is
/// asked per account, and a metric.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct CellRef {
    pub account: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pub product: Option<String>,
    pub metric: String,
}

/// Where and how to draw every cell of the whole cube. DISPLAY.md "3D 큐브".
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct CubeModel {
    accounts: Vec<String>,
    cells: Vec<CubeCell>,
    sliceable: Sliceable,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    focus: Option<Focus>,
    headers: Vec<Header>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    frame: Option<Frame>,
    /// The axes drawn along the frame, kept with the frame they follow.
    axes: Vec<Axis>,
    /// The view the model was made for.
    view: CubeView,
}

/// The box the frame is drawn on, in units of `CELL`: the span of the
/// centres of the drawn blocks, widened by `FRAME_MARGIN` every way.
/// DISPLAY.md "칸의 모양과 색".
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct Frame {
    low: [i32; 3],
    high: [i32; 3],
}

impl Frame {
    /// The frame follows the blocks, not the grid: the outer cells are often
    /// empty, and a frame at their edge would float away from what is drawn.
    fn around(cells: &[CubeCell]) -> Option<Frame> {
        let mut blocks = cells
            .iter()
            .filter(|cell| matches!(cell.look, Look::Block(_)));
        let first = blocks.next()?.at;
        let (low, high) = blocks.fold((first, first), |(low, high), cell| {
            (zip(low, cell.at, i32::min), zip(high, cell.at, i32::max))
        });
        Some(Frame {
            low: zip(low, [FRAME_MARGIN; 3], i32::saturating_sub),
            high: zip(high, [FRAME_MARGIN; 3], i32::saturating_add),
        })
    }

    /// The corner with the lowest `x`, `y` and `z`.
    pub fn low(&self) -> [i32; 3] {
        self.low
    }

    /// The corner with the highest `x`, `y` and `z`.
    pub fn high(&self) -> [i32; 3] {
        self.high
    }
}

/// The name of one row or column of a front view.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct Header {
    axis: Axis,
    id: String,
    name: String,
    at: [i32; 3],
    away: [i32; 3],
}

impl Header {
    pub fn axis(&self) -> Axis {
        self.axis
    }

    pub fn id(&self) -> &str {
        &self.id
    }

    /// The taxonomy name.
    pub fn name(&self) -> &str {
        &self.name
    }

    /// Where the text starts, in units of `CELL`: in line with its row or
    /// column and one cell outside the slice's cells.
    pub fn at(&self) -> [i32; 3] {
        self.at
    }

    /// The unit vector away from the slice's cells, the way the text grows.
    pub fn away(&self) -> [i32; 3] {
        self.away
    }
}

/// Where the viewer stands to face the slice of a front view, in units of
/// `CELL`. DISPLAY.md "단면 분리".
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct Focus {
    low: [i32; 3],
    high: [i32; 3],
    toward: [i32; 3],
    up: [i32; 3],
    width: i32,
    height: i32,
}

impl Focus {
    /// The viewer faces each slice from the side it was pulled out to, so
    /// that it reads in taxonomy order: the first metric is at the back, so
    /// the account slice has it at the viewer's left and the product slice
    /// at the top.
    fn on(axis: Axis, cells: &[CubeCell]) -> Option<Focus> {
        let (toward, up) = match axis {
            Axis::Account => ([-1, 0, 0], [0, 1, 0]),
            Axis::Product => ([0, 1, 0], [0, 0, -1]),
            Axis::Metric => ([0, 0, 1], [0, 1, 0]),
        };
        let first = cells.first()?.at;
        let (low, high) = cells.iter().fold((first, first), |(low, high), cell| {
            (zip(low, cell.at, i32::min), zip(high, cell.at, i32::max))
        });
        let extent = |direction: [i32; 3]| {
            dot(high, direction)
                .saturating_sub(dot(low, direction))
                .saturating_abs()
                .saturating_add(CELL)
        };
        Some(Focus {
            low,
            high,
            toward,
            up,
            width: extent(cross(up, toward)),
            height: extent(up),
        })
    }

    /// The lowest centre of the slice's cells on every axis. With `high`
    /// it spans the slice; their midpoint is the centre of the slice, which
    /// can fall between two units.
    pub fn low(&self) -> [i32; 3] {
        self.low
    }

    pub fn high(&self) -> [i32; 3] {
        self.high
    }

    /// The unit vector from the slice toward the viewer.
    pub fn toward(&self) -> [i32; 3] {
        self.toward
    }

    /// The unit vector of the screen's up.
    pub fn up(&self) -> [i32; 3] {
        self.up
    }

    /// How far the slice's cells reach across the screen, edge to edge. The
    /// span covers the cells only: the headers stand one cell outside them,
    /// so a camera that fits the face has to take `CubeModel::headers` in.
    pub fn width(&self) -> i32 {
        self.width
    }

    /// How far the slice's cells reach along the screen's up, edge to edge,
    /// without the headers as `width` says.
    pub fn height(&self) -> i32 {
        self.height
    }
}

/// The IDs a slice can be taken at, per axis. Every list of slices to choose
/// from reads this one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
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
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct CubeCell {
    account: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    product: Option<String>,
    metric: String,
    at: [i32; 3],
    look: Look,
    dimmed: bool,
    /// The one cell the query's selection names. Never a dimmed cell.
    selected: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(
        feature = "ts",
        ts(optional, as = "Option<crate::table::MarkedCellShape<'static>>")
    )]
    label: Option<MarkedCell>,
}

/// What a cell is drawn as. An empty cell draws nothing, so it has no tone.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(tag = "shape", content = "tone", rename_all = "snake_case")]
pub enum Look {
    Empty,
    Block(Tone),
}

/// The name of a block's colour. The renderer holds the colours.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "snake_case")]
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

    /// Present only in a front view.
    pub fn focus(&self) -> Option<&Focus> {
        self.focus.as_ref()
    }

    /// The names of the rows and then the columns of a front view. Empty in
    /// other views.
    pub fn headers(&self) -> &[Header] {
        &self.headers
    }

    /// Absent in a front view, in a cube with no block, and in a cube with no
    /// metric asked per account and product, which has no cell to be a
    /// block. A slice keeps the frame of the whole cube, so it does not grow.
    pub fn frame(&self) -> Option<&Frame> {
        self.frame.as_ref()
    }

    /// The axes drawn along the frame, in the order account, product,
    /// metric. Empty when there is no frame to draw them on.
    pub fn axes(&self) -> &[Axis] {
        &self.axes
    }
}

impl CubeCell {
    pub fn account(&self) -> &str {
        &self.account
    }

    /// `None` on a cell of a metric asked per account.
    pub fn product(&self) -> Option<&str> {
        self.product.as_deref()
    }

    pub fn metric(&self) -> &str {
        &self.metric
    }

    /// The centre of the cell in units of `CELL` from the centre of the cube,
    /// so it stays an exact integer. `x` runs along accounts left to right,
    /// `y` along products top to bottom going down, and `z` along metrics
    /// going forward.
    pub fn at(&self) -> [i32; 3] {
        self.at
    }

    pub fn look(&self) -> Look {
        self.look
    }

    /// Left in place while a slice is pulled out.
    pub fn dimmed(&self) -> bool {
        self.dimmed
    }

    /// Whether this is the selected cell. DISPLAY.md "칸 고르기".
    pub fn selected(&self) -> bool {
        self.selected
    }

    fn is(&self, cell: &CellRef) -> bool {
        self.account == cell.account && self.product == cell.product && self.metric == cell.metric
    }

    /// In a front view, what the 2D table of the slice shows in this cell,
    /// with its footnote numbers. `None` where that is blank. A cell without
    /// a block can have text, such as `—` or `불가`, since the front shows
    /// what the table shows.
    pub fn label(&self) -> Option<&MarkedCell> {
        self.label.as_ref()
    }

    fn member(&self, axis: Axis) -> Option<&str> {
        match axis {
            Axis::Account => Some(&self.account),
            Axis::Product => self.product.as_deref(),
            Axis::Metric => Some(&self.metric),
        }
    }
}

/// The cube: every account put in by every product by every metric some rule
/// of its own answers, in the default assumption. Metrics asked per account
/// have no place on the product axis, so the whole cube leaves them out. A
/// slice view pulls the slice's cells out of the cube and dims the rest. A
/// front view keeps only the slice's cells, where the slice view puts them,
/// and adds the focus, the labels and the headers. A slice the cube lacks is
/// `SliceError::NotInCube`.
pub fn cube(matrix: &Matrix, query: &CubeQuery<'_>) -> Result<CubeModel, SliceError> {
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
    let slice = match query.view {
        CubeView::Full => None,
        CubeView::Slice(slice) | CubeView::Front(slice) => Some(slice),
    };
    if let Some(slice) = slice
        && !shape.has_slice(slice.axis(), slice.id())
    {
        return Err(SliceError::NotInCube {
            axis: slice.axis(),
            id: slice.id().to_owned(),
        });
    }
    let accounts = grid.accounts();
    let products = &shape.products;
    // Metrics asked per account have no place on the product axis.
    let metrics = &shape.combination;
    let plate = &shape.plate;
    let mut answers: HashMap<(&str, Option<&str>, &str), &CellResult> = HashMap::new();
    for cell in grid.combination() {
        answers.insert(
            (cell.account(), Some(cell.product()), cell.metric()),
            cell.result(),
        );
    }
    for cell in grid.account() {
        answers.insert((cell.account(), None, cell.metric()), cell.result());
    }
    let cell = |account: &str, product: Option<&str>, metric: &str, at| {
        let answer = answers.get(&(account, product, metric));
        debug_assert!(answer.is_some(), "the grid answers every cell of the cube");
        let value = answer.map_or(CellValue::Blank, |answer| value_of(matrix, answer, None));
        let cell = CubeCell {
            account: account.to_owned(),
            product: product.map(str::to_owned),
            metric: metric.to_owned(),
            at,
            look: Look::of(&value),
            dimmed: false,
            selected: false,
            label: None,
        };
        (cell, value)
    };
    // Each cell's value, in the order of `cells`, for the labels of a front.
    let mut cells = Vec::with_capacity(accounts.len() * products.len() * metrics.len());
    let mut values = Vec::with_capacity(cells.capacity());
    for (account_index, account) in accounts.iter().enumerate() {
        for (product_index, product) in products.iter().enumerate() {
            for (metric_index, metric) in metrics.iter().enumerate() {
                let at = [
                    offset(account_index, accounts.len()),
                    -offset(product_index, products.len()),
                    offset(metric_index, metrics.len()),
                ];
                let (cell, value) = cell(account, Some(product), metric, at);
                cells.push(cell);
                values.push(value);
            }
        }
    }
    let mut frame = Frame::around(&cells);
    if let Some(slice) = slice {
        // DISPLAY.md "계좌 단위 항목": the row of metrics asked per account
        // goes out only with its account or its own metric.
        for (account_index, account) in accounts.iter().enumerate() {
            for (metric_index, metric) in plate.iter().enumerate() {
                let with_slice = match slice {
                    SliceRef::Account(id) => account == id,
                    SliceRef::Metric(id) => metric == id,
                    SliceRef::Product(_) => false,
                };
                if with_slice {
                    let at = [
                        offset(account_index, accounts.len()),
                        -(outermost(products.len()) + PLATE_DROP),
                        offset(metric_index, plate.len()),
                    ];
                    let (cell, value) = cell(account, None, metric, at);
                    cells.push(cell);
                    values.push(value);
                }
            }
        }
        for cell in &mut cells {
            let row = if cell.product.is_some() {
                metrics.len()
            } else {
                plate.len()
            };
            pull_out(cell, slice, [accounts.len(), products.len(), row]);
        }
    }
    let mut focus = None;
    let mut headers = Vec::new();
    if let CubeView::Front(slice) = query.view {
        let (kept, kept_values): (Vec<CubeCell>, Vec<CellValue>) = cells
            .into_iter()
            .zip(values)
            .filter(|(cell, _)| !cell.dimmed)
            .unzip();
        cells = kept;
        frame = None;
        focus = Focus::on(slice.axis(), &cells);
        if let Some(focus) = &focus {
            label(&mut cells, kept_values, focus);
            headers = headers_on(matrix, slice.axis(), &cells, focus);
        }
    }
    if let Some(pick) = query.selection {
        let picked = cells.iter_mut().find(|cell| !cell.dimmed && cell.is(pick));
        match picked {
            Some(cell) => cell.selected = true,
            None => return Err(SliceError::NotSelectable(pick.clone())),
        }
    }
    Ok(CubeModel {
        accounts: accounts.to_vec(),
        cells,
        sliceable: Sliceable::of(&shape),
        focus,
        headers,
        axes: match frame {
            Some(_) => vec![Axis::Account, Axis::Product, Axis::Metric],
            None => Vec::new(),
        },
        frame,
        view: query.view.clone(),
    })
}

/// Numbers the footnotes of a front view's cells as one table, in the order
/// DISPLAY.md reads the face: the cube's cells row by row from the top of the
/// screen and left to right, then the row of metrics asked per account. It is
/// the order `slice` reads its tables in, so the text and the numbers are the
/// 2D table's. `values` are the cells' values, in the order of `cells`.
fn label(cells: &mut [CubeCell], values: Vec<CellValue>, focus: &Focus) {
    let right = cross(focus.up, focus.toward);
    let mut read: Vec<(usize, CellValue)> = values.into_iter().enumerate().collect();
    read.sort_by_key(|(index, _)| {
        cells.get(*index).map(|cell| {
            (
                cell.product.is_none(),
                dot(cell.at, focus.up).saturating_neg(),
                dot(cell.at, right),
            )
        })
    });
    let (order, values): (Vec<usize>, Vec<CellValue>) = read.into_iter().unzip();
    let table = number(values);
    for (index, marked) in order.into_iter().zip(table.cells()) {
        if let Some(cell) = cells.get_mut(index)
            && !marked.value().text().is_empty()
        {
            cell.label = Some(marked.clone());
        }
    }
}

/// DISPLAY.md "단면 분리": the members that run down the viewer's left and
/// the members that run across the top of each axis's slice.
fn lines(axis: Axis) -> (Axis, Axis) {
    match axis {
        Axis::Account => (Axis::Product, Axis::Metric),
        Axis::Product => (Axis::Metric, Axis::Account),
        Axis::Metric => (Axis::Product, Axis::Account),
    }
}

/// The names of the rows and columns of a front view. The row of metrics
/// asked per account in an account slice stands apart below the cube, so its
/// columns are named below it, and only where a cell shows something.
fn headers_on(matrix: &Matrix, axis: Axis, cells: &[CubeCell], focus: &Focus) -> Vec<Header> {
    let (rows, columns) = lines(axis);
    let on_plate = |cell: &CubeCell| axis == Axis::Account && cell.product.is_none();
    let all: Vec<&CubeCell> = cells.iter().collect();
    let top: Vec<&CubeCell> = cells.iter().filter(|cell| !on_plate(cell)).collect();
    let below: Vec<&CubeCell> = cells
        .iter()
        .filter(|cell| on_plate(cell) && cell.label.is_some())
        .collect();
    let down = zip([0; 3], focus.up, i32::saturating_sub);
    let mut headers = along(matrix, rows, &all, cross(focus.toward, focus.up));
    headers.extend(along(matrix, columns, &top, focus.up));
    headers.extend(along(matrix, columns, &below, down));
    headers
}

/// Of `cells`, the members of `own` in the order they first appear, each in
/// line with its cells and one cell past them toward `away`.
fn along(matrix: &Matrix, own: Axis, cells: &[&CubeCell], away: [i32; 3]) -> Vec<Header> {
    let named: Vec<&&CubeCell> = cells
        .iter()
        .filter(|cell| cell.member(own).is_some())
        .collect();
    let Some(reach) = named.iter().map(|cell| dot(cell.at, away)).max() else {
        return Vec::new();
    };
    let [x, y, z] = away;
    let sign = x.saturating_add(y).saturating_add(z);
    let outside = reach.saturating_add(CELL).saturating_mul(sign);
    let mut seen: Vec<&str> = Vec::new();
    let mut headers = Vec::new();
    for cell in named {
        let Some(id) = cell.member(own).filter(|id| !seen.contains(id)) else {
            continue;
        };
        seen.push(id);
        headers.push(Header {
            axis: own,
            id: id.to_owned(),
            name: name_of(matrix.taxonomy(), own, id).unwrap_or(id).to_owned(),
            at: zip(
                cell.at,
                away,
                |at, part| if part == 0 { at } else { outside },
            ),
            away,
        });
    }
    headers
}

fn zip(a: [i32; 3], b: [i32; 3], with: impl Fn(i32, i32) -> i32) -> [i32; 3] {
    let ([a0, a1, a2], [b0, b1, b2]) = (a, b);
    [with(a0, b0), with(a1, b1), with(a2, b2)]
}

fn dot(a: [i32; 3], b: [i32; 3]) -> i32 {
    let [x, y, z] = zip(a, b, i32::saturating_mul);
    x.saturating_add(y).saturating_add(z)
}

fn cross(a: [i32; 3], b: [i32; 3]) -> [i32; 3] {
    let ([a0, a1, a2], [b0, b1, b2]) = (a, b);
    let term =
        |p: i32, q: i32, r: i32, t: i32| p.saturating_mul(q).saturating_sub(r.saturating_mul(t));
    [
        term(a1, b2, a2, b1),
        term(a2, b0, a0, b2),
        term(a0, b1, a1, b0),
    ]
}

/// The units of a place in a cell. Every place and length of the model is an
/// integer of these units: a twentieth of a cell holds the half cell of a row
/// of even length, the quarter cell of the row of metrics asked per account,
/// and the 0.6 cell of the frame exactly.
pub const CELL: i32 = 20;

/// How far the frame lies past the centre of the outermost block: half a
/// block and a hand of air, so no edge touches a face.
const FRAME_MARGIN: i32 = CELL * 6 / 10;

/// How far past the centre of the cube's outermost row a pulled-out slice
/// stands, in units of `CELL`. DISPLAY.md "단면 분리".
const PULL: i32 = 2 * CELL;

/// How far below the centre of the lowest product row the row of metrics
/// asked per account stands, in units of `CELL`: next to it, with a quarter of
/// a cell between so the two parts read as separate.
const PLATE_DROP: i32 = CELL + CELL / 4;

/// The centre of the outermost of `count` cells in a row, in units of `CELL`
/// from the middle of the row: `CELL / 2 × (count − 1)`. A row of no cells
/// gives half a cell inside the middle, as the TypeScript engine does.
fn outermost(count: usize) -> i32 {
    i32::try_from(count)
        .unwrap_or(i32::MAX)
        .saturating_sub(1)
        .saturating_mul(CELL / 2)
}

/// Moves `cell` out of the cube along the axis of `slice` when it belongs to
/// the slice, and dims it in place when not. `counts` is how many accounts,
/// products and metrics stand in the row the cell is pulled out of.
fn pull_out(cell: &mut CubeCell, slice: &SliceRef, counts: [usize; 3]) {
    let [accounts, products, metrics] = counts;
    match slice {
        SliceRef::Account(id) if cell.account == *id => {
            cell.at[0] = -(outermost(accounts) + PULL);
        }
        SliceRef::Product(id) if cell.product.as_deref() == Some(id) => {
            cell.at[1] = outermost(products) + PULL;
        }
        SliceRef::Metric(id) if cell.metric == *id => {
            cell.at[2] = outermost(metrics) + PULL;
        }
        SliceRef::Account(_) | SliceRef::Product(_) | SliceRef::Metric(_) => cell.dimmed = true,
    }
}

/// The centre of the `index`-th of `count` cells in a row, in units of `CELL`
/// from the middle of the row: `CELL / 2 × (2 × index − (count − 1))`.
fn offset(index: usize, count: usize) -> i32 {
    let whole = |value: usize| i32::try_from(value).unwrap_or(i32::MAX);
    whole(index)
        .saturating_mul(2)
        .saturating_sub(whole(count).saturating_sub(1))
        .saturating_mul(CELL / 2)
}
