mod argument;
#[cfg(feature = "cube")]
mod engine;
mod error;
mod js;
mod number;
mod types;

use std::rc::Rc;

use matrix_query::{CellQuery, DatasetText, DiffQuery};
use wasm_bindgen::prelude::*;

use crate::argument::Fields;
use crate::types::{CellArgs, DatasetArgs, DiffArgs};

#[wasm_bindgen(typescript_custom_section)]
const TYPES: &str = include_str!("types.d.ts");

/// The merged data, made from the text of the data files.
#[wasm_bindgen]
pub struct Matrix {
    /// Shared with the engines made from it, so freeing the `Matrix` in JS
    /// leaves them working.
    inner: Rc<matrix_query::Matrix>,
}

#[wasm_bindgen]
impl Matrix {
    /// Throws a `DataError` for data that cannot be merged and a
    /// `QueryError` for an argument of the wrong shape.
    #[wasm_bindgen(constructor)]
    pub fn new(
        #[wasm_bindgen(unchecked_param_type = "Dataset")] dataset: JsValue,
    ) -> Result<Matrix, JsValue> {
        let dataset = read_dataset(&dataset).map_err(|invalid| error::invalid(&invalid))?;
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
        taxonomy: fields.string("taxonomy"),
        sources: fields.string("sources"),
        rules: fields.texts("rules"),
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
