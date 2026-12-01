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
    ObjectOfStrings,
}

impl Expected {
    pub(crate) fn name(self) -> &'static str {
        match self {
            Expected::String => "string",
            Expected::Boolean => "boolean",
            Expected::Object => "object",
            Expected::ObjectOfStrings => "object of strings",
        }
    }

    pub(crate) fn article(self) -> &'static str {
        match self {
            Expected::String | Expected::Boolean => "a",
            Expected::Object | Expected::ObjectOfStrings => "an",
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

    /// `undefined` is absent.
    pub(crate) fn optional_string(&mut self, key: &'static str) -> Option<String> {
        self.optional(key, Expected::String, |value| value.as_string())
    }

    /// `undefined` is absent.
    pub(crate) fn optional_flag(&mut self, key: &'static str) -> Option<bool> {
        self.optional(key, Expected::Boolean, |value| value.as_bool())
    }

    fn optional<T>(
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

    /// A plain object whose every value is a string, as name and text pairs
    /// in the order of its keys. A `Map` or an array is not one.
    pub(crate) fn texts(&mut self, key: &'static str) -> Vec<(String, String)> {
        let pairs = self
            .get(key)
            .filter(is_plain_object)
            .and_then(|value| entries(&value).ok())
            .and_then(|entries| {
                entries
                    .iter()
                    .map(|entry| {
                        let name = Reflect::get_u32(&entry, 0).ok()?.as_string()?;
                        let text = Reflect::get_u32(&entry, 1).ok()?.as_string()?;
                        Some((name, text))
                    })
                    .collect::<Option<Vec<_>>>()
            });
        pairs.unwrap_or_else(|| {
            self.wrong(key, Expected::ObjectOfStrings);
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
fn is_plain_object(value: &JsValue) -> bool {
    if !value.is_object() {
        return false;
    }
    let Ok(prototype) = Reflect::get_prototype_of(value) else {
        return false;
    };
    prototype.is_null() || Reflect::get_prototype_of(&prototype).is_ok_and(|above| above.is_null())
}
