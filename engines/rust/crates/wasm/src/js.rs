use js_sys::JSON;
use serde::Serialize;
use wasm_bindgen::JsValue;

/// The JS value of `value`, made by `JSON.parse`. Unlike assigning keys one
/// by one, it defines its own properties and runs no JS, so an inherited
/// setter is never called and nothing it throws can pass through wasm while
/// the engine is in the middle of a call.
pub(crate) fn to_js(value: &impl Serialize) -> Result<JsValue, JsValue> {
    let text =
        serde_json::to_string(value).map_err(|error| js_sys::Error::new(&error.to_string()))?;
    JSON::parse(&text)
}
