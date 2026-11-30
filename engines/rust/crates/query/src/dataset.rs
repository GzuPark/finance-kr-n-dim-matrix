use std::collections::BTreeMap;

use serde_json::Value;

/// The files the caller read, as text. `rules` pairs a name the caller chose
/// (usually the file name) with that file's text.
pub struct DatasetText<'a> {
    pub taxonomy: &'a str,
    pub sources: &'a str,
    pub rules: Vec<(&'a str, &'a str)>,
}

/// The data could not be merged. The kinds of problems are decided in #98.
#[derive(Debug)]
pub struct DataError {
    pub input: String,
    pub message: String,
}

pub struct Matrix {
    rules: BTreeMap<String, Value>,
}

impl Matrix {
    pub fn new(input: &DatasetText<'_>) -> Result<Matrix, DataError> {
        let mut rules = BTreeMap::new();
        for (name, text) in &input.rules {
            for rule in records(name, text, "rules")? {
                let id = rule
                    .get("id")
                    .and_then(Value::as_str)
                    .ok_or_else(|| error(name, "a rule has no string id"))?
                    .to_owned();
                rules.insert(id, rule);
            }
        }
        Ok(Matrix { rules })
    }

    /// The rule with this ID, as recorded in its file.
    pub fn rule(&self, id: &str) -> Option<&Value> {
        self.rules.get(id)
    }
}

fn records(name: &str, text: &str, key: &str) -> Result<Vec<Value>, DataError> {
    let mut file: Value =
        serde_json::from_str(text).map_err(|parse| error(name, &parse.to_string()))?;
    match file.get_mut(key).map(Value::take) {
        Some(Value::Array(items)) => Ok(items),
        _ => Err(error(name, &format!("no {key} list"))),
    }
}

fn error(input: &str, message: &str) -> DataError {
    DataError {
        input: input.to_owned(),
        message: message.to_owned(),
    }
}
