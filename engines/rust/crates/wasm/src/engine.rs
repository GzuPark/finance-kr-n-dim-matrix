use std::cell::RefCell;

use serde::Serialize;
use wasm_bindgen::prelude::*;

use crate::argument::{Fields, Invalid, strings};
use crate::types::EngineArgs;
use crate::{Matrix, error};

#[wasm_bindgen(typescript_custom_section)]
const CUBE_TYPES: &str = include_str!("cube.d.ts");

/// The state of a cube, made without a canvas. RUST_ENGINE.md "엔진의 상태".
#[wasm_bindgen]
pub struct Engine {
    inner: RefCell<matrix_engine::Engine>,
}

#[wasm_bindgen]
impl Engine {
    /// `options` is `{ date }`, the query date the engine keeps.
    #[wasm_bindgen(constructor)]
    pub fn new(
        matrix: &Matrix,
        #[wasm_bindgen(unchecked_param_type = "EngineOptions")] options: JsValue,
    ) -> Result<Engine, JsValue> {
        let options = read_options(&options).map_err(|invalid| error::invalid(&invalid))?;
        let inner = matrix_engine::Engine::new(matrix.inner.clone(), &options.date)
            .map_err(|error| error::slice_error(&error))?;
        Ok(Engine {
            inner: RefCell::new(inner),
        })
    }

    /// Puts `accounts` in the cube, in taxonomy order once each. An account
    /// the taxonomy lacks is a `QueryError` and changes nothing.
    #[wasm_bindgen(js_name = setAccounts)]
    pub fn set_accounts(
        &self,
        #[wasm_bindgen(unchecked_param_type = "string[]")] accounts: JsValue,
    ) -> Result<(), JsValue> {
        let accounts =
            strings(&accounts, "accounts").map_err(|invalid| error::invalid(&invalid))?;
        let accounts: Vec<&str> = accounts.iter().map(String::as_str).collect();
        self.inner
            .borrow_mut()
            .set_accounts(&accounts)
            .map_err(|error| error::slice_error(&error))?;
        Ok(())
    }

    /// A new object on every read.
    #[wasm_bindgen(getter, unchecked_return_type = "EngineState")]
    pub fn state(&self) -> Result<JsValue, JsValue> {
        let state = self.inner.borrow().state().clone();
        Ok(state.serialize(&serde_wasm_bindgen::Serializer::json_compatible())?)
    }
}

fn read_options(value: &JsValue) -> Result<EngineArgs, Vec<Invalid>> {
    let mut fields = Fields::of(value, "options")?;
    let read = EngineArgs {
        date: fields.string("date"),
    };
    fields.finish(read)
}
