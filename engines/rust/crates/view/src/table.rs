use matrix_query::{CellQuery, Matrix, QueryError};
use serde::Serialize;
use serde::ser::{SerializeMap, Serializer};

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
pub struct Table {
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
    let mut footnotes: Vec<String> = Vec::new();
    let mut cells = Vec::with_capacity(query.cells.len());
    for cell in query.cells {
        let value = cell_value(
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
        )?;
        let marks = value
            .footnotes()
            .iter()
            .map(|sentence| {
                let index = footnotes
                    .iter()
                    .position(|known| known == sentence)
                    .unwrap_or_else(|| {
                        footnotes.push(sentence.clone());
                        footnotes.len() - 1
                    });
                index + 1
            })
            .collect();
        cells.push(MarkedCell { value, marks });
    }
    Ok(Table { cells, footnotes })
}

impl Serialize for MarkedCell {
    /// The keys of the `display_table` contract cases. A key that does not
    /// apply is absent.
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut map = serializer.serialize_map(None)?;
        map.serialize_entry("kind", self.value.kind())?;
        map.serialize_entry("text", self.value.text())?;
        if self.value.pending() {
            map.serialize_entry("pending", &true)?;
        }
        if !self.marks.is_empty() {
            map.serialize_entry("marks", &self.marks)?;
        }
        map.end()
    }
}
