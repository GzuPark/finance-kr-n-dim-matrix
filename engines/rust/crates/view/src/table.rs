use std::collections::HashMap;

use matrix_query::{CellQuery, Matrix, QueryError};
use serde::Serialize;
use serde::ser::Serializer;

use crate::cell_value::{CellValue, cell_value};
use crate::situation::Situation;

/// The cells of one table in reading order, left to right and top to
/// bottom, with what every cell shares. CELL_VALUE.md "표의 각주 번호".
#[derive(Debug, Clone, Copy)]
pub struct TableQuery<'a> {
    pub date: &'a str,
    pub situation: Option<Situation>,
    pub include_pending: bool,
    pub include_unverified: bool,
    pub cells: &'a [TableCell<'a>],
}

/// One cell of a table, as a cell query names it.
#[derive(Debug, Clone, Copy)]
pub struct TableCell<'a> {
    pub account: &'a str,
    pub product: Option<&'a str>,
    pub metric: &'a str,
}

/// The cells with their footnotes numbered, and the sentences in number
/// order, so mark 1 is `footnotes()[0]`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(rename = "DisplayTable"))]
pub struct Table {
    #[cfg_attr(feature = "ts", ts(as = "Vec<MarkedCellShape<'static>>"))]
    cells: Vec<MarkedCell>,
    footnotes: Vec<String>,
}

/// A cell's value with the numbers of its footnotes, in its footnote order.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MarkedCell {
    value: CellValue,
    marks: Vec<usize>,
}

impl Table {
    pub fn cells(&self) -> &[MarkedCell] {
        &self.cells
    }

    pub fn footnotes(&self) -> &[String] {
        &self.footnotes
    }
}

impl MarkedCell {
    pub fn value(&self) -> &CellValue {
        &self.value
    }

    /// Empty when the cell has no footnote.
    pub fn marks(&self) -> &[usize] {
        &self.marks
    }
}

/// Numbers from 1 in the order sentences first appear; the same sentence
/// shares one number. The first cell whose query is 잘못된 입력 stops the
/// table, and its problems are the error.
pub fn table(matrix: &Matrix, query: &TableQuery<'_>) -> Result<Table, QueryError> {
    let values = query
        .cells
        .iter()
        .map(|cell| {
            cell_value(
                matrix,
                &CellQuery {
                    date: query.date,
                    account: cell.account,
                    product: cell.product,
                    metric: cell.metric,
                    include_pending: query.include_pending,
                    include_unverified: query.include_unverified,
                },
                query.situation,
            )
        })
        .collect::<Result<Vec<_>, _>>()?;
    Ok(number(values))
}

/// The values in reading order with their footnotes numbered as one table.
pub(crate) fn number(values: Vec<CellValue>) -> Table {
    let mut footnotes: Vec<String> = Vec::new();
    let mut numbers: HashMap<String, usize> = HashMap::new();
    let cells = values
        .into_iter()
        .map(|value| {
            let marks = value
                .footnotes()
                .iter()
                .map(|sentence| {
                    *numbers.entry(sentence.clone()).or_insert_with(|| {
                        footnotes.push(sentence.clone());
                        footnotes.len()
                    })
                })
                .collect();
            MarkedCell { value, marks }
        })
        .collect();
    Table { cells, footnotes }
}

/// What a `MarkedCell` serializes to: the keys of the `display_table`
/// contract cases. A key that does not apply is absent. Serializing through
/// this one type keeps the TypeScript declaration and the output alike.
#[derive(Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(rename = "MarkedCell"))]
pub struct MarkedCellShape<'a> {
    kind: &'a str,
    text: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    pending: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    marks: Option<&'a [usize]>,
}

impl Serialize for MarkedCell {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        MarkedCellShape {
            kind: self.value.kind(),
            text: self.value.text(),
            pending: self.value.pending().then_some(true),
            marks: (!self.marks.is_empty()).then_some(self.marks.as_slice()),
        }
        .serialize(serializer)
    }
}
