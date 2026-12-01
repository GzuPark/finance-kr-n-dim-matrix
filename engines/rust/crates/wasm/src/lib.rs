mod argument;
mod error;

use matrix_query::{CellQuery, DatasetText};
use serde::Serialize;
use wasm_bindgen::prelude::*;

use crate::argument::Fields;

/// The merged data, made from the text of the data files.
#[wasm_bindgen]
pub struct Matrix {
    inner: matrix_query::Matrix,
}

#[wasm_bindgen]
impl Matrix {
    /// `dataset` is `{ taxonomy, sources, rules }`: the text of each file, with
    /// `rules` keyed by a name the problems use.
    #[wasm_bindgen(constructor)]
    pub fn new(dataset: JsValue) -> Result<Matrix, JsValue> {
        let mut fields =
            Fields::of(&dataset, "dataset").map_err(|invalid| error::invalid(&invalid))?;
        let taxonomy = fields.string("taxonomy");
        let sources = fields.string("sources");
        let rules = fields.texts("rules");
        let (taxonomy, sources, rules) = fields
            .finish((taxonomy, sources, rules))
            .map_err(|invalid| error::invalid(&invalid))?;
        let inner = matrix_query::Matrix::new(&DatasetText {
            taxonomy: &taxonomy,
            sources: &sources,
            rules: rules
                .iter()
                .map(|(name, text)| (name.as_str(), text.as_str()))
                .collect(),
        })
        .map_err(|error| error::data_error(&error))?;
        Ok(Matrix { inner })
    }

    /// The entries that answer one cell, as QUERY.md "칸 조회" gives them.
    pub fn cell(&self, query: JsValue) -> Result<JsValue, JsValue> {
        let mut fields = Fields::of(&query, "query").map_err(|invalid| error::invalid(&invalid))?;
        let date = fields.string("date");
        let account = fields.string("account");
        let metric = fields.string("metric");
        let product = fields.optional_string("product");
        let include_pending = fields.flag("include_pending");
        let include_unverified = fields.flag("include_unverified");
        fields
            .finish(())
            .map_err(|invalid| error::invalid(&invalid))?;
        let result = self
            .inner
            .cell(&CellQuery {
                date: &date,
                account: &account,
                product: product.as_deref(),
                metric: &metric,
                include_pending,
                include_unverified,
            })
            .map_err(|error| error::query_error(&error))?;
        Ok(result.serialize(&serde_wasm_bindgen::Serializer::json_compatible())?)
    }
}
