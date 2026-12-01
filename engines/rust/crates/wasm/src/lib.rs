mod error;

use std::collections::BTreeMap;

use matrix_query::{CellQuery, DatasetText};
use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

/// The merged data, made from the text of the data files.
#[wasm_bindgen]
pub struct Matrix {
    inner: matrix_query::Matrix,
}

#[derive(Deserialize)]
struct DatasetInput {
    taxonomy: String,
    sources: String,
    rules: BTreeMap<String, String>,
}

#[derive(Deserialize)]
struct CellInput {
    date: String,
    account: String,
    product: Option<String>,
    metric: String,
    #[serde(default)]
    include_pending: bool,
    #[serde(default)]
    include_unverified: bool,
}

#[wasm_bindgen]
impl Matrix {
    #[wasm_bindgen(constructor)]
    pub fn new(input: JsValue) -> Result<Matrix, JsValue> {
        let input: DatasetInput = serde_wasm_bindgen::from_value(input)?;
        let inner = matrix_query::Matrix::new(&DatasetText {
            taxonomy: &input.taxonomy,
            sources: &input.sources,
            rules: input
                .rules
                .iter()
                .map(|(name, text)| (name.as_str(), text.as_str()))
                .collect(),
        })
        .map_err(|error| error::data_error(&error))?;
        Ok(Matrix { inner })
    }

    pub fn cell(&self, query: JsValue) -> Result<JsValue, JsValue> {
        let query: CellInput = serde_wasm_bindgen::from_value(query)?;
        let result = self
            .inner
            .cell(&CellQuery {
                date: &query.date,
                account: &query.account,
                product: query.product.as_deref(),
                metric: &query.metric,
                include_pending: query.include_pending,
                include_unverified: query.include_unverified,
            })
            .map_err(|error| error::query_error(&error))?;
        Ok(result.serialize(&serde_wasm_bindgen::Serializer::json_compatible())?)
    }
}
