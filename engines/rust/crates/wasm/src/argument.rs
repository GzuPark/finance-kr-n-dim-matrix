use js_sys::{Object, Reflect};
use wasm_bindgen::{JsCast, JsValue};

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

    fn get(&self, key: &str) -> JsValue {
        Reflect::get(&self.object, &JsValue::from_str(key)).unwrap_or(JsValue::UNDEFINED)
    }

    fn wrong(&mut self, key: &'static str, expected: Expected) {
        self.invalid.push(Invalid { key, expected });
    }

    pub(crate) fn string(&mut self, key: &'static str) -> String {
        let value = self.get(key);
        value.as_string().unwrap_or_else(|| {
            self.wrong(key, Expected::String);
            String::new()
        })
    }

    /// `undefined` is absent.
    pub(crate) fn optional_string(&mut self, key: &'static str) -> Option<String> {
        let value = self.get(key);
        if value.is_undefined() {
            return None;
        }
        let text = value.as_string();
        if text.is_none() {
            self.wrong(key, Expected::String);
        }
        text
    }

    /// `undefined` is absent.
    pub(crate) fn optional_flag(&mut self, key: &'static str) -> Option<bool> {
        let value = self.get(key);
        if value.is_undefined() {
            return None;
        }
        let flag = value.as_bool();
        if flag.is_none() {
            self.wrong(key, Expected::Boolean);
        }
        flag
    }

    /// An object whose every value is a string, as name and text pairs in
    /// the order of its keys.
    pub(crate) fn texts(&mut self, key: &'static str) -> Vec<(String, String)> {
        let value = self.get(key);
        let pairs = value
            .is_object()
            .then(|| {
                Object::entries(value.unchecked_ref::<Object>())
                    .iter()
                    .map(|entry| {
                        let name = Reflect::get_u32(&entry, 0).ok()?.as_string()?;
                        let text = Reflect::get_u32(&entry, 1).ok()?.as_string()?;
                        Some((name, text))
                    })
                    .collect::<Option<Vec<_>>>()
            })
            .flatten()
            .filter(|_| !js_sys::Array::is_array(&value));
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
