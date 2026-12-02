mod argument;
#[cfg(feature = "cube")]
mod engine;
mod error;
mod js;
mod number;
mod types;
mod view;

use std::rc::Rc;

use matrix_query::{DatasetText, DiffGridQuery, DiffQuery, GridQuery};
use matrix_view::Axis;
use wasm_bindgen::prelude::*;

use crate::argument::Fields;
use crate::argument::{Expected, Invalid, strings};
use crate::types::{CellArgs, DatasetArgs, DiffArgs, DiffGridArgs, GridArgs, GridSliceArgs};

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
            .cell(&query.as_query())
            .map_err(|error| error::query_error(&error))?;
        js::to_js(&result)
    }

    /// Whether a rule of the queried metric itself applies to the cell on
    /// that date, chosen as `cell` chooses rules, even where `cell` answers
    /// `ineligible`. Throws as `cell` does. The TypeScript engine's `ruled`.
    pub fn ruled(
        &self,
        #[wasm_bindgen(unchecked_param_type = "CellQuery")] query: JsValue,
    ) -> Result<bool, JsValue> {
        let query = read_cell(&query).map_err(|invalid| error::invalid(&invalid))?;
        self.inner
            .ruled(&query.as_query())
            .map_err(|error| error::query_error(&error))
    }

    /// The axes, each in the order of the taxonomy file. A new object on
    /// every read.
    #[wasm_bindgen(getter, unchecked_return_type = "Taxonomy")]
    pub fn taxonomy(&self) -> Result<JsValue, JsValue> {
        js::to_js(self.inner.taxonomy())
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
    #[wasm_bindgen(unchecked_return_type = "GridResult<CellResult>")]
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
                slice: query.slice.as_ref().map(GridSliceArgs::as_slice),
                include_pending: query.include_pending.unwrap_or(false),
                include_unverified: query.include_unverified.unwrap_or(false),
            })
            .map_err(|error| error::query_error(&error))?;
        js::to_js(&result)
    }

    /// Many cells compared between two dates at once, each as `diff`
    /// compares it. The accounts absent select those with a rule in effect
    /// on either date. Throws a `QueryError` for a query the caller can
    /// fix. The TypeScript engine's `diffGrid`.
    #[wasm_bindgen(js_name = diffGrid, unchecked_return_type = "GridResult<DiffResult>")]
    pub fn diff_grid(
        &self,
        #[wasm_bindgen(unchecked_param_type = "DiffGridQuery")] query: JsValue,
    ) -> Result<JsValue, JsValue> {
        let query = read_diff_grid(&query).map_err(|invalid| error::invalid(&invalid))?;
        let accounts: Option<Vec<&str>> = query
            .accounts
            .as_ref()
            .map(|accounts| accounts.iter().map(String::as_str).collect());
        let result = self
            .inner
            .diff_grid(&DiffGridQuery {
                from: &query.from,
                to: &query.to,
                accounts: accounts.as_deref(),
                slice: query.slice.as_ref().map(GridSliceArgs::as_slice),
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
    let slice = read_grid_slice(&mut fields);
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
/// The keys of `read_grid` with `from` and `to` for its `date`, read in the
/// same order.
fn read_diff_grid(value: &JsValue) -> Result<DiffGridArgs, Vec<Invalid>> {
    let mut fields = Fields::of(value, "query")?;
    let from = fields.string("from");
    let to = fields.string("to");
    let include_pending = fields.optional_flag("include_pending");
    let include_unverified = fields.optional_flag("include_unverified");
    let slice = read_grid_slice(&mut fields);
    let accounts = read_accounts(&mut fields);
    let read = DiffGridArgs {
        from,
        to,
        accounts,
        slice,
        include_pending,
        include_unverified,
    };
    fields.finish(read)
}

/// The slice of a grid, or `None` when `slice` is absent or of the wrong
/// shape, which is rejected.
fn read_grid_slice(fields: &mut Fields) -> Option<GridSliceArgs> {
    fields.optional_value("slice").and_then(|slice| {
        let read = read_slice(&slice);
        if read.is_none() {
            fields.reject("slice", Expected::GridSlice);
        }
        read
    })
}

fn read_slice(value: &JsValue) -> Option<GridSliceArgs> {
    let mut fields = Fields::of(value, "slice").ok()?;
    let axis = fields.string("axis");
    let id = fields.string("id");
    let axis = read_axis(&axis)?;
    fields.finish(GridSliceArgs { axis, id }).ok()
}

pub(crate) fn read_axis(axis: &str) -> Option<Axis> {
    match axis {
        "account" => Some(Axis::Account),
        "product" => Some(Axis::Product),
        "metric" => Some(Axis::Metric),
        _ => None,
    }
}

/// The accounts to put in, or `None` when `accounts` is absent.
pub(crate) fn read_accounts(fields: &mut Fields) -> Option<Vec<String>> {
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

/// A situation a screen can offer, or `None` when `situation` is absent.
pub(crate) fn read_situation(fields: &mut Fields) -> Option<matrix_view::Situation> {
    fields.optional("situation", Expected::SelectableSituation, |value| {
        value
            .as_string()
            .and_then(|id| matrix_view::Situation::parse(&id).ok())
    })
}
