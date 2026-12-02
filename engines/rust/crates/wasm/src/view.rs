use std::rc::Rc;

use matrix_query::{CellQuery, GridSlice};
use matrix_view::{Axis, SliceQuery, TableCell, TableQuery};
use wasm_bindgen::prelude::*;

use crate::argument::{Expected, Fields, Invalid};
use crate::js::to_js;
use crate::types::{DisplayArgs, SliceQueryArgs, TableArgs, TableCellArgs};
use crate::{Matrix, error, read_accounts, read_axis, read_situation};

/// What a screen shows of a matrix: one cell's value, a table, a slice, and
/// with the cube the cube itself. The TypeScript engine's `View`.
#[wasm_bindgen]
pub struct View {
    /// Shared with the `Matrix`, so freeing it in JS leaves the view working.
    inner: Rc<matrix_query::Matrix>,
}

/// The view of `matrix`. The TypeScript engine's `createView`.
#[wasm_bindgen(js_name = createView)]
pub fn create_view(matrix: &Matrix) -> View {
    View {
        inner: Rc::clone(&matrix.inner),
    }
}

#[wasm_bindgen]
impl View {
    /// The one value of a cell with its footnotes, CELL_VALUE.md. Throws a
    /// `QueryError` for a query the caller can fix, a `situation` a screen
    /// cannot offer among them.
    #[wasm_bindgen(unchecked_return_type = "CellDisplay")]
    pub fn display(
        &self,
        #[wasm_bindgen(unchecked_param_type = "DisplayQuery")] query: JsValue,
    ) -> Result<JsValue, JsValue> {
        let query = read_display(&query).map_err(|invalid| error::invalid(&invalid))?;
        let value = matrix_view::cell_value(
            &self.inner,
            &CellQuery {
                date: &query.date,
                account: &query.account,
                product: query.product.as_deref(),
                metric: &query.metric,
                include_pending: query.include_pending.unwrap_or(false),
                include_unverified: query.include_unverified.unwrap_or(false),
            },
            query.situation,
        )
        .map_err(|error| error::query_error(&error))?;
        to_js(&value)
    }

    /// The cells of one table with their footnotes numbered as one table,
    /// CELL_VALUE.md "표의 각주 번호". Throws a `QueryError` with the problems
    /// of the first cell the caller can fix.
    #[wasm_bindgen(js_name = displayTable, unchecked_return_type = "DisplayTable")]
    pub fn display_table(
        &self,
        #[wasm_bindgen(unchecked_param_type = "TableQuery")] query: JsValue,
    ) -> Result<JsValue, JsValue> {
        let query = read_table(&query).map_err(|invalid| error::invalid(&invalid))?;
        let cells: Vec<TableCell<'_>> = query
            .cells
            .iter()
            .map(|cell| TableCell {
                account: &cell.account,
                product: cell.product.as_deref(),
                metric: &cell.metric,
            })
            .collect();
        let table = matrix_view::table(
            &self.inner,
            &TableQuery {
                date: &query.date,
                situation: query.situation,
                include_pending: query.include_pending.unwrap_or(false),
                include_unverified: query.include_unverified.unwrap_or(false),
                cells: &cells,
            },
        )
        .map_err(|error| error::query_error(&error))?;
        to_js(&table)
    }

    /// The values of one slice for a table without 3D, DISPLAY.md "정면".
    /// Throws a `QueryError` for a query the caller can fix and for a slice
    /// the cube lacks.
    #[wasm_bindgen(unchecked_return_type = "Slice")]
    pub fn slice(
        &self,
        #[wasm_bindgen(unchecked_param_type = "SliceQuery")] query: JsValue,
    ) -> Result<JsValue, JsValue> {
        let query = read_slice_query(&query).map_err(|invalid| error::invalid(&invalid))?;
        let accounts: Option<Vec<&str>> = query
            .accounts
            .as_ref()
            .map(|accounts| accounts.iter().map(String::as_str).collect());
        let values = matrix_view::slice(
            &self.inner,
            &SliceQuery {
                date: &query.date,
                accounts: accounts.as_deref(),
                slice: match query.axis {
                    Axis::Account => GridSlice::Account(&query.id),
                    Axis::Product => GridSlice::Product(&query.id),
                    Axis::Metric => GridSlice::Metric(&query.id),
                },
                situation: query.situation,
                include_pending: query.include_pending.unwrap_or(false),
            },
        )
        .map_err(|error| error::slice_error(&error))?;
        to_js(&values)
    }

    /// The situations a screen can offer, for a picker. A new list on every
    /// read.
    #[wasm_bindgen(getter, unchecked_return_type = "SelectableSituation[]")]
    pub fn situations(&self) -> Result<JsValue, JsValue> {
        let ids: Vec<&str> = matrix_view::Situation::selectable()
            .iter()
            .map(|situation| situation.id())
            .collect();
        to_js(&ids)
    }
}

#[cfg(feature = "cube")]
#[wasm_bindgen]
impl View {
    /// The cube of one day, as an engine of that day and those accounts
    /// shows it in `view`. A `selection` no cell of the cube can take is
    /// selected nowhere, as in the TypeScript engine. Throws a `QueryError`
    /// for a query the caller can fix and for a slice the cube lacks.
    #[wasm_bindgen(unchecked_return_type = "CubeModel")]
    pub fn cube(
        &self,
        #[wasm_bindgen(unchecked_param_type = "CubeQuery")] query: JsValue,
    ) -> Result<JsValue, JsValue> {
        let query = read_cube_query(&query).map_err(|invalid| error::invalid(&invalid))?;
        let accounts: Option<Vec<&str>> = query
            .accounts
            .as_ref()
            .map(|accounts| accounts.iter().map(String::as_str).collect());
        let view = query.view.unwrap_or(matrix_view::CubeView::Full);
        let made = |selection| {
            matrix_view::cube(
                &self.inner,
                &matrix_view::CubeQuery {
                    date: &query.date,
                    accounts: accounts.as_deref(),
                    view: &view,
                    selection,
                    include_pending: query.include_pending.unwrap_or(false),
                },
            )
        };
        let model = match made(query.selection.as_ref()) {
            Err(matrix_view::SliceError::NotSelectable(_)) => made(None),
            made => made,
        }
        .map_err(|error| error::slice_error(&error))?;
        to_js(&model)
    }
}

/// A view or a selection of the wrong shape names the key it is under, as
/// the engine's `setView` and `select` name it.
#[cfg(feature = "cube")]
fn read_cube_query(value: &JsValue) -> Result<crate::types::CubeQueryArgs, Vec<Invalid>> {
    let mut fields = Fields::of(value, "query")?;
    let date = fields.string("date");
    let accounts = read_accounts(&mut fields);
    let include_pending = fields.optional_flag("include_pending");
    let mut wrong = Vec::new();
    let view = match fields
        .optional_value("view")
        .map(|view| crate::engine::read_view(&view))
    {
        Some(Ok(view)) => Some(view),
        Some(Err(invalid)) => {
            wrong.extend(invalid);
            None
        }
        None => None,
    };
    let selection = match fields
        .optional_value("selection")
        .map(|cell| crate::engine::read_cell(&cell))
    {
        Some(Ok(cell)) => cell,
        Some(Err(invalid)) => {
            wrong.extend(invalid);
            None
        }
        None => None,
    };
    for one in wrong {
        fields.reject(one.key, one.expected);
    }
    let read = crate::types::CubeQueryArgs {
        date,
        accounts,
        include_pending,
        view,
        selection,
    };
    fields.finish(read)
}

fn read_display(value: &JsValue) -> Result<DisplayArgs, Vec<Invalid>> {
    let mut fields = Fields::of(value, "query")?;
    let read = DisplayArgs {
        date: fields.string("date"),
        account: fields.string("account"),
        metric: fields.string("metric"),
        product: fields.optional_string("product"),
        include_pending: fields.optional_flag("include_pending"),
        include_unverified: fields.optional_flag("include_unverified"),
        situation: read_situation(&mut fields),
    };
    fields.finish(read)
}

fn read_table(value: &JsValue) -> Result<TableArgs, Vec<Invalid>> {
    let mut fields = Fields::of(value, "query")?;
    let date = fields.string("date");
    let cells = match fields
        .optional_value("cells")
        .map(|cells| read_cells(&cells))
    {
        Some(Ok(cells)) => cells,
        Some(Err(Some(invalid))) => {
            for one in invalid {
                fields.reject(one.key, one.expected);
            }
            Vec::new()
        }
        None | Some(Err(None)) => {
            fields.reject("cells", Expected::TableCells);
            Vec::new()
        }
    };
    let read = TableArgs {
        date,
        cells,
        include_pending: fields.optional_flag("include_pending"),
        include_unverified: fields.optional_flag("include_unverified"),
        situation: read_situation(&mut fields),
    };
    fields.finish(read)
}

/// The cells of a table. `Err(None)` when `value` is not an array, and the
/// keys of the first cell of the wrong shape otherwise, as a cell query
/// names them. A cell that is not an object has neither `account` nor
/// `metric`.
fn read_cells(value: &JsValue) -> Result<Vec<TableCellArgs>, Option<Vec<Invalid>>> {
    if !js_sys::Array::is_array(value) {
        return Err(None);
    }
    js_sys::Array::from(value)
        .iter()
        .map(|cell| {
            let missing = || {
                ["account", "metric"].map(|key| Invalid {
                    key,
                    expected: Expected::String,
                })
            };
            let mut fields = Fields::of(&cell, "cells").map_err(|_| Some(missing().to_vec()))?;
            let read = TableCellArgs {
                account: fields.string("account"),
                metric: fields.string("metric"),
                product: fields.optional_string("product"),
            };
            fields.finish(read).map_err(Some)
        })
        .collect()
}

fn read_slice_query(value: &JsValue) -> Result<SliceQueryArgs, Vec<Invalid>> {
    let mut fields = Fields::of(value, "query")?;
    let date = fields.string("date");
    let accounts = read_accounts(&mut fields);
    let include_pending = fields.optional_flag("include_pending");
    let axis = fields
        .optional_value("axis")
        .and_then(|axis| axis.as_string())
        .and_then(|axis| read_axis(&axis));
    if axis.is_none() {
        fields.reject("axis", Expected::Axis);
    }
    let read = SliceQueryArgs {
        date,
        accounts,
        include_pending,
        axis: axis.unwrap_or(Axis::Account),
        id: fields.string("id"),
        situation: read_situation(&mut fields),
    };
    fields.finish(read)
}
