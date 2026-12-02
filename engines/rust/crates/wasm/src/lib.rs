mod argument;
#[cfg(feature = "cube")]
mod engine;
mod error;
mod js;
mod number;
mod types;

use std::rc::Rc;

use matrix_query::{CellQuery, DatasetText, DiffQuery, GridQuery, GridSlice};
use matrix_view::{Axis, SliceQuery, TableCell, TableQuery};
use wasm_bindgen::prelude::*;

use crate::argument::Fields;
use crate::argument::{Expected, Invalid, strings};
use crate::types::{
    CellArgs, DatasetArgs, DiffArgs, DisplayArgs, GridArgs, GridSliceArgs, SliceQueryArgs,
    TableArgs, TableCellArgs,
};

#[wasm_bindgen(typescript_custom_section)]
const TYPES: &str = include_str!("types.d.ts");

/// The merged data, made from the text of the data files.
#[wasm_bindgen]
pub struct Matrix {
    /// Shared with the engines made from it, so freeing the `Matrix` in JS
    /// leaves them working.
    inner: Rc<matrix_query::Matrix>,
}

/// The merged data of `input`. Throws a `DataError` for data that cannot be
/// merged and a `QueryError` for an argument of the wrong shape. The
/// TypeScript engine's `createMatrix`.
#[wasm_bindgen(js_name = createMatrix)]
pub fn create_matrix(
    #[wasm_bindgen(unchecked_param_type = "Dataset")] input: JsValue,
) -> Result<Matrix, JsValue> {
    Matrix::new(&input)
}

#[wasm_bindgen]
impl Matrix {
    fn new(input: &JsValue) -> Result<Matrix, JsValue> {
        let dataset = read_dataset(input).map_err(|invalid| error::invalid(&invalid))?;
        let numbers = number::unsupported_numbers(&dataset.rules);
        let merged = matrix_query::Matrix::new(&DatasetText {
            taxonomy: &dataset.taxonomy,
            sources: &dataset.sources,
            rules: dataset
                .rules
                .iter()
                .map(|(name, text)| (name.as_str(), text.as_str()))
                .collect(),
        });
        match merged {
            Ok(inner) if numbers.is_empty() => Ok(Matrix {
                inner: Rc::new(inner),
            }),
            Ok(_) => Err(error::data_error(&[], &numbers)),
            Err(error) => Err(error::data_error(error.problems(), &numbers)),
        }
    }

    /// The entries that answer one cell, as QUERY.md "칸 조회" gives them.
    /// Throws a `QueryError` for a query the caller can fix.
    #[wasm_bindgen(unchecked_return_type = "CellResult")]
    pub fn cell(
        &self,
        #[wasm_bindgen(unchecked_param_type = "CellQuery")] query: JsValue,
    ) -> Result<JsValue, JsValue> {
        let query = read_cell(&query).map_err(|invalid| error::invalid(&invalid))?;
        let result = self
            .inner
            .cell(&CellQuery {
                date: &query.date,
                account: &query.account,
                product: query.product.as_deref(),
                metric: &query.metric,
                include_pending: query.include_pending.unwrap_or(false),
                include_unverified: query.include_unverified.unwrap_or(false),
            })
            .map_err(|error| error::query_error(&error))?;
        js::to_js(&result)
    }

    /// The axes, each in the order of the taxonomy file. A new object on
    /// every read.
    #[wasm_bindgen(getter, unchecked_return_type = "Taxonomy")]
    pub fn taxonomy(&self) -> Result<JsValue, JsValue> {
        js::to_js(self.inner.taxonomy())
    }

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
        js::to_js(&value)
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
        js::to_js(&table)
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
        js::to_js(&values)
    }

    /// The situations a screen can offer, for a picker. A new list on every
    /// read.
    #[wasm_bindgen(getter, unchecked_return_type = "SelectableSituation[]")]
    pub fn situations(&self) -> Result<JsValue, JsValue> {
        let ids: Vec<&str> = matrix_view::Situation::selectable()
            .iter()
            .map(|situation| situation.id())
            .collect();
        js::to_js(&ids)
    }

    /// The rule with this ID, as its file records it. Throws a `QueryError`
    /// for an ID no file has.
    #[wasm_bindgen(unchecked_return_type = "Recorded")]
    pub fn rule(
        &self,
        #[wasm_bindgen(unchecked_param_type = "string")] id: JsValue,
    ) -> Result<JsValue, JsValue> {
        let id = read_id(&id)?;
        let rule = self
            .inner
            .rule(&id)
            .map_err(|error| error::query_error(&error))?;
        js::to_js(rule)
    }

    /// The source with this ID, as the sources file records it. Throws a
    /// `QueryError` for an ID the file lacks.
    #[wasm_bindgen(unchecked_return_type = "Recorded")]
    pub fn source(
        &self,
        #[wasm_bindgen(unchecked_param_type = "string")] id: JsValue,
    ) -> Result<JsValue, JsValue> {
        let id = read_id(&id)?;
        let source = self
            .inner
            .source(&id)
            .map_err(|error| error::query_error(&error))?;
        js::to_js(source)
    }

    /// Many cells of one date at once, each as `cell` answers it.
    /// QUERY.md "전체와 단면 조회". Throws a `QueryError` for a query the
    /// caller can fix.
    #[wasm_bindgen(unchecked_return_type = "GridResult")]
    pub fn grid(
        &self,
        #[wasm_bindgen(unchecked_param_type = "GridQuery")] query: JsValue,
    ) -> Result<JsValue, JsValue> {
        let query = read_grid(&query).map_err(|invalid| error::invalid(&invalid))?;
        let accounts: Option<Vec<&str>> = query
            .accounts
            .as_ref()
            .map(|accounts| accounts.iter().map(String::as_str).collect());
        let result = self
            .inner
            .grid(&GridQuery {
                date: &query.date,
                accounts: accounts.as_deref(),
                slice: query.slice.as_ref().map(|slice| match slice.axis {
                    Axis::Account => GridSlice::Account(&slice.id),
                    Axis::Product => GridSlice::Product(&slice.id),
                    Axis::Metric => GridSlice::Metric(&slice.id),
                }),
                include_pending: query.include_pending.unwrap_or(false),
                include_unverified: query.include_unverified.unwrap_or(false),
            })
            .map_err(|error| error::query_error(&error))?;
        js::to_js(&result)
    }

    /// How one cell differs between two dates, as QUERY.md "두 날짜 비교"
    /// gives it. Throws a `QueryError` for a query the caller can fix.
    #[wasm_bindgen(unchecked_return_type = "DiffResult")]
    pub fn diff(
        &self,
        #[wasm_bindgen(unchecked_param_type = "DiffQuery")] query: JsValue,
    ) -> Result<JsValue, JsValue> {
        let query = read_diff(&query).map_err(|invalid| error::invalid(&invalid))?;
        let result = self
            .inner
            .diff(&DiffQuery {
                from: &query.from,
                to: &query.to,
                account: &query.account,
                product: query.product.as_deref(),
                metric: &query.metric,
                include_pending: query.include_pending.unwrap_or(false),
                include_unverified: query.include_unverified.unwrap_or(false),
            })
            .map_err(|error| error::query_error(&error))?;
        js::to_js(&result)
    }
}

fn read_dataset(value: &JsValue) -> Result<DatasetArgs, Vec<argument::Invalid>> {
    let mut fields = Fields::of(value, "dataset")?;
    let read = DatasetArgs {
        taxonomy: fields.json("taxonomy"),
        sources: fields.json("sources"),
        rules: fields.jsons("rules"),
    };
    fields.finish(read)
}

fn read_cell(value: &JsValue) -> Result<CellArgs, Vec<argument::Invalid>> {
    let mut fields = Fields::of(value, "query")?;
    let read = CellArgs {
        date: fields.string("date"),
        account: fields.string("account"),
        metric: fields.string("metric"),
        product: fields.optional_string("product"),
        include_pending: fields.optional_flag("include_pending"),
        include_unverified: fields.optional_flag("include_unverified"),
    };
    fields.finish(read)
}

fn read_diff(value: &JsValue) -> Result<DiffArgs, Vec<argument::Invalid>> {
    let mut fields = Fields::of(value, "query")?;
    let read = DiffArgs {
        from: fields.string("from"),
        to: fields.string("to"),
        account: fields.string("account"),
        metric: fields.string("metric"),
        product: fields.optional_string("product"),
        include_pending: fields.optional_flag("include_pending"),
        include_unverified: fields.optional_flag("include_unverified"),
    };
    fields.finish(read)
}

fn read_grid(value: &JsValue) -> Result<GridArgs, Vec<Invalid>> {
    let mut fields = Fields::of(value, "query")?;
    let date = fields.string("date");
    let include_pending = fields.optional_flag("include_pending");
    let include_unverified = fields.optional_flag("include_unverified");
    let slice = fields.optional_value("slice").and_then(|slice| {
        let read = read_slice(&slice);
        if read.is_none() {
            fields.reject("slice", Expected::GridSlice);
        }
        read
    });
    let accounts = read_accounts(&mut fields);
    let read = GridArgs {
        date,
        accounts,
        slice,
        include_pending,
        include_unverified,
    };
    fields.finish(read)
}

/// `{ axis, id }` with a known axis, or `None` for anything else.
fn read_slice(value: &JsValue) -> Option<GridSliceArgs> {
    let mut fields = Fields::of(value, "slice").ok()?;
    let axis = fields.string("axis");
    let id = fields.string("id");
    let axis = read_axis(&axis)?;
    fields.finish(GridSliceArgs { axis, id }).ok()
}

fn read_axis(axis: &str) -> Option<Axis> {
    match axis {
        "account" => Some(Axis::Account),
        "product" => Some(Axis::Product),
        "metric" => Some(Axis::Metric),
        _ => None,
    }
}

/// The accounts to put in, or `None` when `accounts` is absent.
fn read_accounts(fields: &mut Fields) -> Option<Vec<String>> {
    let accounts = fields.optional_value("accounts")?;
    let read = strings(&accounts, "accounts").ok();
    if read.is_none() {
        fields.reject("accounts", Expected::Strings);
    }
    read
}

fn read_id(value: &JsValue) -> Result<String, JsValue> {
    value.as_string().ok_or_else(|| {
        error::invalid(&[Invalid {
            key: "id",
            expected: Expected::String,
        }])
    })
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

/// A situation a screen can offer, or `None` when `situation` is absent.
pub(crate) fn read_situation(fields: &mut Fields) -> Option<matrix_view::Situation> {
    fields.optional("situation", Expected::SelectableSituation, |value| {
        value
            .as_string()
            .and_then(|id| matrix_view::Situation::parse(&id).ok())
    })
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
