use std::collections::HashMap;
use std::fmt;

use matrix_query::{
    CellResult, GridQuery, GridSlice, Matrix, Member, Metric, QueryError, RuledMetricsQuery, Scope,
    Taxonomy,
};
use serde::Serialize;

use crate::cell_value::{CellValue, value_of};
use crate::cube::CellRef;
use crate::situation::Situation;
use crate::table::{MarkedCell, TableCell, number};

/// One slice of the cube, read for the same grid as the cube: the date, the
/// accounts put in, and whether pending rules count.
#[derive(Debug, Clone, Copy)]
pub struct SliceQuery<'a> {
    pub date: &'a str,
    /// The accounts to put in. `None` selects the default accounts.
    pub accounts: Option<&'a [&'a str]>,
    pub slice: GridSlice<'a>,
    pub situation: Option<Situation>,
    pub include_pending: bool,
}

/// An axis of the cube.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "snake_case")]
pub enum Axis {
    Account,
    Product,
    Metric,
}

impl Axis {
    pub fn id(self) -> &'static str {
        match self {
            Axis::Account => "account",
            Axis::Product => "product",
            Axis::Metric => "metric",
        }
    }

    /// The title of the axis on the cube: a word for the axis, not a name of
    /// one of its members.
    pub fn title(self) -> &'static str {
        match self {
            Axis::Account => "계좌",
            Axis::Product => "상품",
            Axis::Metric => "항목",
        }
    }
}

/// The values of one slice for a table without 3D, DISPLAY.md "정면".
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct Slice {
    axis: Axis,
    id: String,
    /// The cells of metrics asked per account and product.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    combination: Option<SliceTable>,
    /// The cells of metrics asked per account.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    account: Option<SliceTable>,
    /// One numbering over both tables, the combination one first, each read
    /// row by row.
    footnotes: Vec<String>,
}

/// One rectangular table. `cells[r][c]` belongs to `rows[r]` and `columns[c]`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct SliceTable {
    row_axis: Axis,
    column_axis: Axis,
    rows: Vec<SliceMember>,
    columns: Vec<SliceMember>,
    #[cfg_attr(
        feature = "ts",
        ts(as = "Vec<Vec<crate::table::MarkedCellShape<'static>>>")
    )]
    cells: Vec<Vec<MarkedCell>>,
}

/// A row or a column, with its taxonomy name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct SliceMember {
    id: String,
    name: String,
}

impl Slice {
    pub fn axis(&self) -> Axis {
        self.axis
    }

    pub fn id(&self) -> &str {
        &self.id
    }

    pub fn combination(&self) -> Option<&SliceTable> {
        self.combination.as_ref()
    }

    pub fn account(&self) -> Option<&SliceTable> {
        self.account.as_ref()
    }

    pub fn footnotes(&self) -> &[String] {
        &self.footnotes
    }
}

impl SliceTable {
    pub fn row_axis(&self) -> Axis {
        self.row_axis
    }

    pub fn column_axis(&self) -> Axis {
        self.column_axis
    }

    pub fn rows(&self) -> &[SliceMember] {
        &self.rows
    }

    pub fn columns(&self) -> &[SliceMember] {
        &self.columns
    }

    pub fn cells(&self) -> &[Vec<MarkedCell>] {
        &self.cells
    }
}

impl SliceMember {
    pub fn id(&self) -> &str {
        &self.id
    }

    pub fn name(&self) -> &str {
        &self.name
    }
}

/// Why a slice, or a cube looked at through one, cannot be read.
#[derive(Debug)]
pub enum SliceError {
    /// The date or the accounts. From `slice`, also an ID the taxonomy
    /// lacks.
    Query(QueryError),
    /// The cube has no slice there: an account not put in, a metric no rule
    /// answers, or a product when the cube has no metric. From `cube`, also
    /// an ID the taxonomy lacks, since its view never reaches the grid.
    NotInCube { axis: Axis, id: String },
    /// A selection the cube cannot pick: a cell it lacks, one of an account
    /// not put in, or a dimmed one.
    NotSelectable(CellRef),
}

impl From<QueryError> for SliceError {
    fn from(error: QueryError) -> SliceError {
        SliceError::Query(error)
    }
}

impl fmt::Display for SliceError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            SliceError::Query(error) => error.fmt(formatter),
            SliceError::NotInCube { axis, id } => write!(
                formatter,
                "{} {} is not in the cube",
                axis.id(),
                serde_json::Value::String(id.clone())
            ),
            SliceError::NotSelectable(cell) => {
                let quoted = |text: &str| serde_json::Value::String(text.to_owned());
                write!(formatter, "cell of account {}", quoted(&cell.account))?;
                if let Some(product) = &cell.product {
                    write!(formatter, ", product {}", quoted(product))?;
                }
                write!(
                    formatter,
                    " and metric {} cannot be selected",
                    quoted(&cell.metric)
                )
            }
        }
    }
}

impl std::error::Error for SliceError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            SliceError::Query(error) => Some(error),
            SliceError::NotInCube { .. } | SliceError::NotSelectable(_) => None,
        }
    }
}

/// The taxonomy name of a member of `axis`.
pub(crate) fn name_of<'t>(taxonomy: &'t Taxonomy, axis: Axis, id: &str) -> Option<&'t str> {
    match axis {
        Axis::Account => find(taxonomy.accounts(), id),
        Axis::Product => find(taxonomy.products(), id),
        Axis::Metric => taxonomy
            .metrics()
            .iter()
            .find(|metric| metric.id() == id)
            .map(Metric::name),
    }
}

fn find<'t>(members: &'t [Member], id: &str) -> Option<&'t str> {
    members
        .iter()
        .find(|member| member.id() == id)
        .map(Member::name)
}

/// What the cube has: the accounts put in, every product, and the metrics
/// some rule of their own answers, split by scope.
pub(crate) struct Shape<'a> {
    pub(crate) accounts: Vec<&'a str>,
    pub(crate) products: Vec<&'a str>,
    pub(crate) combination: Vec<&'a str>,
    pub(crate) plate: Vec<&'a str>,
}

impl<'a> Shape<'a> {
    /// `ruled` is what `ruled_metrics` answers for every account put in.
    pub(crate) fn new(taxonomy: &'a Taxonomy, accounts: &'a [String], ruled: &[&str]) -> Self {
        let of_scope = |scope| {
            taxonomy
                .metrics()
                .iter()
                .filter(|metric| metric.scope() == scope && ruled.contains(&metric.id()))
                .map(|metric| metric.id())
                .collect()
        };
        Shape {
            accounts: accounts.iter().map(String::as_str).collect(),
            products: taxonomy
                .products()
                .iter()
                .map(|product| product.id())
                .collect(),
            combination: of_scope(Scope::Combination),
            plate: of_scope(Scope::Account),
        }
    }

    /// Whether the cube has a slice at `id` of `axis`. Every choice of a
    /// slice asks this.
    pub(crate) fn has_slice(&self, axis: Axis, id: &str) -> bool {
        !plans(axis, id, self).is_empty()
    }
}

/// Which part of a slice a table is.
#[derive(Clone, Copy)]
enum Part {
    Combination,
    Account,
}

/// The rows and columns of one table and where its cells sit.
struct Plan<'a> {
    part: Part,
    row_axis: Axis,
    column_axis: Axis,
    rows: Vec<&'a str>,
    columns: Vec<&'a str>,
    /// The fixed axis and ID, which with a row and a column names a cell.
    fixed: (Axis, &'a str),
}

impl<'a> Plan<'a> {
    fn cell(&self, row: &'a str, column: &'a str) -> TableCell<'a> {
        let mut cell = TableCell {
            account: "",
            product: None,
            metric: "",
        };
        for (axis, id) in [self.fixed, (self.row_axis, row), (self.column_axis, column)] {
            match axis {
                Axis::Account => cell.account = id,
                Axis::Product => cell.product = Some(id),
                Axis::Metric => cell.metric = id,
            }
        }
        cell
    }

    /// The cells row by row, the order footnotes are numbered in.
    fn reading_order(&self) -> Vec<TableCell<'a>> {
        self.rows
            .iter()
            .flat_map(|row| self.columns.iter().map(|column| self.cell(row, column)))
            .collect()
    }
}

/// The tables of the slice, in the order of DISPLAY.md "정면". A slice of a
/// member the cube lacks has none.
fn plans<'a>(axis: Axis, id: &'a str, shape: &Shape<'a>) -> Vec<Plan<'a>> {
    let plan = |part, row_axis, column_axis, rows: &[&'a str], columns: &[&'a str]| Plan {
        part,
        row_axis,
        column_axis,
        rows: rows.to_vec(),
        columns: columns.to_vec(),
        fixed: (axis, id),
    };
    let candidates = match axis {
        Axis::Account if shape.accounts.contains(&id) => vec![
            plan(
                Part::Combination,
                Axis::Product,
                Axis::Metric,
                &shape.products,
                &shape.combination,
            ),
            plan(
                Part::Account,
                Axis::Account,
                Axis::Metric,
                &[id],
                &shape.plate,
            ),
        ],
        Axis::Product if shape.products.contains(&id) => vec![plan(
            Part::Combination,
            Axis::Metric,
            Axis::Account,
            &shape.combination,
            &shape.accounts,
        )],
        Axis::Metric if shape.combination.contains(&id) => vec![plan(
            Part::Combination,
            Axis::Product,
            Axis::Account,
            &shape.products,
            &shape.accounts,
        )],
        Axis::Metric if shape.plate.contains(&id) => vec![plan(
            Part::Account,
            Axis::Metric,
            Axis::Account,
            &[id],
            &shape.accounts,
        )],
        Axis::Account | Axis::Product | Axis::Metric => Vec::new(),
    };
    candidates
        .into_iter()
        .filter(|plan| !plan.rows.is_empty() && !plan.columns.is_empty())
        .collect()
}

/// The values of one slice, each cell as `cell_value` gives it and the
/// footnotes numbered as `table` numbers the slice's cells in reading order.
pub fn slice(matrix: &Matrix, query: &SliceQuery<'_>) -> Result<Slice, SliceError> {
    // Every account put in, not the one an account slice narrows the grid
    // to: a metric stays when some account put in has a rule for it. It
    // checks the date and the accounts before the slice, as `cube` does.
    let ruled = matrix.ruled_metrics(&RuledMetricsQuery {
        date: query.date,
        accounts: query.accounts,
        include_pending: query.include_pending,
        include_unverified: false,
    })?;
    let taxonomy = matrix.taxonomy();
    let (axis, id) = match query.slice {
        GridSlice::Account(id) => (Axis::Account, id),
        GridSlice::Product(id) => (Axis::Product, id),
        GridSlice::Metric(id) => (Axis::Metric, id),
    };
    let not_in_cube = || SliceError::NotInCube {
        axis,
        id: id.to_owned(),
    };
    // An ID the taxonomy lacks is not in the cube either, so the grid never
    // sees it and only the slice's cells are read.
    if name_of(taxonomy, axis, id).is_none() {
        return Err(not_in_cube());
    }
    let grid = matrix.grid(&GridQuery {
        date: query.date,
        accounts: query.accounts,
        slice: Some(query.slice),
        include_pending: query.include_pending,
        include_unverified: false,
    })?;
    let shape = Shape::new(taxonomy, grid.accounts(), &ruled);
    let plans = plans(axis, id, &shape);
    if plans.is_empty() {
        return Err(not_in_cube());
    }
    // The grid has already answered every cell of the slice, so each value
    // comes from its answer instead of a second query.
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
    let values = plans
        .iter()
        .flat_map(Plan::reading_order)
        .map(|cell| {
            let answer = answers.get(&(cell.account, cell.product, cell.metric));
            debug_assert!(answer.is_some(), "the grid answers every cell of its slice");
            answer.map_or(CellValue::Blank, |answer| {
                value_of(matrix, answer, query.situation)
            })
        })
        .collect();
    let numbered = number(values);
    let member = |axis, id: &str| SliceMember {
        id: id.to_owned(),
        name: name_of(taxonomy, axis, id).unwrap_or(id).to_owned(),
    };
    let mut marked = numbered.cells().iter();
    let mut result = Slice {
        axis,
        id: id.to_owned(),
        combination: None,
        account: None,
        footnotes: numbered.footnotes().to_vec(),
    };
    for plan in &plans {
        let cells = plan
            .rows
            .iter()
            .map(|_| marked.by_ref().take(plan.columns.len()).cloned().collect())
            .collect();
        let filled = SliceTable {
            row_axis: plan.row_axis,
            column_axis: plan.column_axis,
            rows: plan
                .rows
                .iter()
                .map(|row| member(plan.row_axis, row))
                .collect(),
            columns: plan
                .columns
                .iter()
                .map(|column| member(plan.column_axis, column))
                .collect(),
            cells,
        };
        match plan.part {
            Part::Combination => result.combination = Some(filled),
            Part::Account => result.account = Some(filled),
        }
    }
    Ok(result)
}
