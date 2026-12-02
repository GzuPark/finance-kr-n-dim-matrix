use js_sys::{Array, Object, Reflect};
use wasm_bindgen::prelude::wasm_bindgen;
use wasm_bindgen::{JsCast, JsValue};

#[wasm_bindgen]
extern "C" {
    /// `Object.entries`, catching what a getter or a proxy throws.
    #[wasm_bindgen(js_namespace = Object, js_name = entries, catch)]
    fn entries(object: &JsValue) -> Result<Array, JsValue>;
}

/// A value of the wrong type under `key`, which only a caller from JS can
/// pass. RUST_ENGINE.md "질의": the shape is checked here, the meaning inside.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Invalid {
    pub(crate) key: &'static str,
    pub(crate) expected: Expected,
}

/// What `key` should have held.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Expected {
    String,
    Boolean,
    Object,
    Strings,
    GridSlice,
    TableCells,
    Axis,
    #[cfg(feature = "cube")]
    Function,
    #[cfg(feature = "cube")]
    CubeView,
    SelectableSituation,
    #[cfg(feature = "cube")]
    CellRef,
    #[cfg(feature = "cube")]
    HtmlCanvasElement,
    #[cfg(feature = "cube")]
    Theme,
    #[cfg(feature = "cube")]
    Background,
}

impl Expected {
    pub(crate) fn name(self) -> &'static str {
        match self {
            Expected::String => "string",
            Expected::Boolean => "boolean",
            Expected::Object => "object",
            Expected::Strings => "string[]",
            Expected::GridSlice => "GridSlice",
            Expected::TableCells => "TableCell[]",
            Expected::Axis => "Axis",
            #[cfg(feature = "cube")]
            Expected::Function => "function",
            #[cfg(feature = "cube")]
            Expected::CubeView => "CubeView",
            Expected::SelectableSituation => "SelectableSituation",
            #[cfg(feature = "cube")]
            Expected::CellRef => "CellRef",
            #[cfg(feature = "cube")]
            Expected::HtmlCanvasElement => "HTMLCanvasElement",
            #[cfg(feature = "cube")]
            Expected::Theme => "Theme",
            #[cfg(feature = "cube")]
            Expected::Background => "Background",
        }
    }

    pub(crate) fn article(self) -> &'static str {
        match self {
            Expected::String
            | Expected::Boolean
            | Expected::Strings
            | Expected::GridSlice
            | Expected::SelectableSituation
            | Expected::TableCells => "a",
            Expected::Axis => "an",
            #[cfg(feature = "cube")]
            Expected::HtmlCanvasElement => "an",
            #[cfg(feature = "cube")]
            Expected::Function
            | Expected::CubeView
            | Expected::CellRef
            | Expected::Theme
            | Expected::Background => "a",
            Expected::Object => "an",
        }
    }
}

/// Reads the keys of one JS object, gathering every key of the wrong type.
pub(crate) struct Fields {
    object: Object,
    invalid: Vec<Invalid>,
}

impl Fields {
    /// The object `value` is, read as `key`. Anything else is invalid alone.
    pub(crate) fn of(value: &JsValue, key: &'static str) -> Result<Fields, Vec<Invalid>> {
        if value.is_object() {
            Ok(Fields {
                object: value.clone().unchecked_into(),
                invalid: Vec::new(),
            })
        } else {
            Err(vec![Invalid {
                key,
                expected: Expected::Object,
            }])
        }
    }

    /// The value under `key`, or `None` when reading it throws.
    fn get(&self, key: &str) -> Option<JsValue> {
        Reflect::get(&self.object, &JsValue::from_str(key)).ok()
    }

    fn wrong(&mut self, key: &'static str, expected: Expected) {
        self.invalid.push(Invalid { key, expected });
    }

    pub(crate) fn string(&mut self, key: &'static str) -> String {
        let text = self.get(key).and_then(|value| value.as_string());
        text.unwrap_or_else(|| {
            self.wrong(key, Expected::String);
            String::new()
        })
    }

    /// Whether `key` is `undefined`. A key that throws is not absent.
    #[cfg(feature = "cube")]
    pub(crate) fn is_absent(&self, key: &str) -> bool {
        self.get(key).is_some_and(|value| value.is_undefined())
    }

    /// The value under `key`, or `None` when it is `undefined`. A getter
    /// that throws gives `null`, which no reader of a value accepts.
    pub(crate) fn optional_value(&mut self, key: &'static str) -> Option<JsValue> {
        match self.get(key) {
            Some(value) if value.is_undefined() => None,
            Some(value) => Some(value),
            None => Some(JsValue::NULL),
        }
    }

    /// Records that `key` held a value of the wrong type.
    pub(crate) fn reject(&mut self, key: &'static str, expected: Expected) {
        self.wrong(key, expected);
    }

    /// `undefined` is absent.
    pub(crate) fn optional_string(&mut self, key: &'static str) -> Option<String> {
        self.optional(key, Expected::String, |value| value.as_string())
    }

    /// `undefined` is absent.
    pub(crate) fn optional_flag(&mut self, key: &'static str) -> Option<bool> {
        self.optional(key, Expected::Boolean, |value| value.as_bool())
    }

    /// `undefined` is absent; `read` gives `None` for a value of the wrong
    /// type.
    pub(crate) fn optional<T>(
        &mut self,
        key: &'static str,
        expected: Expected,
        read: impl Fn(&JsValue) -> Option<T>,
    ) -> Option<T> {
        let value = self.get(key);
        if value.as_ref().is_some_and(JsValue::is_undefined) {
            return None;
        }
        let read = value.as_ref().and_then(read);
        if read.is_none() {
            self.wrong(key, expected);
        }
        read
    }

    /// `undefined` and `null` are absent; `read` gives `None` for a value
    /// of the wrong type. A getter that throws is of the wrong type.
    #[cfg(feature = "cube")]
    pub(crate) fn nullable<T>(
        &mut self,
        key: &'static str,
        expected: Expected,
        read: impl Fn(&JsValue) -> Option<T>,
    ) -> Option<T> {
        if self.get(key).is_some_and(|value| value.is_null()) {
            return None;
        }
        self.optional(key, expected, read)
    }

    /// Any value as the JSON text it parses from, for the merge to read.
    pub(crate) fn json(&mut self, key: &'static str) -> String {
        json_text(&self.get(key).unwrap_or(JsValue::UNDEFINED))
    }

    /// A plain object of any values, as name and JSON text pairs in the
    /// order of its keys. A `Map` or an array is not one.
    pub(crate) fn jsons(&mut self, key: &'static str) -> Vec<(String, String)> {
        let pairs = self
            .get(key)
            .filter(is_plain_object)
            .and_then(|value| entries(&value).ok())
            .and_then(|entries| {
                entries
                    .iter()
                    .map(|entry| {
                        let name = Reflect::get_u32(&entry, 0).ok()?.as_string()?;
                        let value = Reflect::get_u32(&entry, 1).ok()?;
                        Some((name, json_text(&value)))
                    })
                    .collect::<Option<Vec<_>>>()
            });
        pairs.unwrap_or_else(|| {
            self.wrong(key, Expected::Object);
            Vec::new()
        })
    }

    /// The keys read, or every key of the wrong type.
    pub(crate) fn finish<T>(self, read: T) -> Result<T, Vec<Invalid>> {
        if self.invalid.is_empty() {
            Ok(read)
        } else {
            Err(self.invalid)
        }
    }
}

/// An object made by `{}` or `Object.create(null)`, in any realm: its
/// prototype is `null` or an `Object.prototype`, whose own prototype is
/// `null`. A `Map` or an array has a prototype in between.
/// `value` as `JSON.stringify` writes it, or `null` for what it cannot
/// write, as `undefined`, so the merge finds a file that is not an object.
fn json_text(value: &JsValue) -> String {
    js_sys::JSON::stringify(value)
        .ok()
        .and_then(|text| text.as_string())
        .unwrap_or_else(|| "null".to_owned())
}

fn is_plain_object(value: &JsValue) -> bool {
    if !value.is_object() {
        return false;
    }
    let Ok(prototype) = Reflect::get_prototype_of(value) else {
        return false;
    };
    prototype.is_null() || Reflect::get_prototype_of(&prototype).is_ok_and(|above| above.is_null())
}

/// The array of strings `value` is, read as `key`. Every read catches what a
/// getter or a proxy throws, so nothing escapes past the caller's borrows.
pub(crate) fn strings(value: &JsValue, key: &'static str) -> Result<Vec<String>, Vec<Invalid>> {
    let invalid = || {
        vec![Invalid {
            key,
            expected: Expected::Strings,
        }]
    };
    if !Array::is_array(value) {
        return Err(invalid());
    }
    let length = Reflect::get(value, &JsValue::from_str("length"))
        .ok()
        .and_then(|length| length.as_f64())
        .ok_or_else(invalid)?;
    let mut read = Vec::new();
    let mut index = 0_u32;
    while f64::from(index) < length {
        let item = Reflect::get_u32(value, index)
            .ok()
            .and_then(|item| item.as_string())
            .ok_or_else(invalid)?;
        read.push(item);
        index = index.checked_add(1).ok_or_else(invalid)?;
    }
    Ok(read)
}
