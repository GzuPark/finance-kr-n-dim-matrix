use std::collections::BTreeMap;
use std::collections::btree_map::Entry;

use serde_json::Value;

use crate::taxonomy::Taxonomy;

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

impl std::fmt::Display for DataError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(formatter, "{}: {}", self.input, self.message)
    }
}

impl std::error::Error for DataError {}

pub struct Matrix {
    taxonomy: Taxonomy,
    rules: BTreeMap<String, Value>,
    sources: BTreeMap<String, Value>,
}

impl Matrix {
    pub fn new(input: &DatasetText<'_>) -> Result<Matrix, DataError> {
        let mut rules = BTreeMap::new();
        for (name, text) in &input.rules {
            index(name, records(name, text, "rules")?, &mut rules)?;
        }
        let mut sources = BTreeMap::new();
        index(
            "sources",
            records("sources", input.sources, "sources")?,
            &mut sources,
        )?;
        let taxonomy = Taxonomy::parse(input.taxonomy)
            .map_err(|parse| error("taxonomy", &parse.to_string()))?;
        Ok(Matrix {
            taxonomy,
            rules,
            sources,
        })
    }

    pub fn taxonomy(&self) -> &Taxonomy {
        &self.taxonomy
    }

    /// The rule with this ID, as recorded in its file.
    pub fn rule(&self, id: &str) -> Option<&Value> {
        self.rules.get(id)
    }

    /// The source with this ID, as recorded in the sources file.
    pub fn source(&self, id: &str) -> Option<&Value> {
        self.sources.get(id)
    }
}

fn index(
    name: &str,
    items: Vec<Value>,
    by_id: &mut BTreeMap<String, Value>,
) -> Result<(), DataError> {
    for item in items {
        let id = item
            .get("id")
            .and_then(Value::as_str)
            .ok_or_else(|| error(name, "an item has no string id"))?
            .to_owned();
        match by_id.entry(id) {
            Entry::Vacant(slot) => {
                slot.insert(item);
            }
            Entry::Occupied(slot) => {
                return Err(error(name, &format!("duplicate id {}", slot.key())));
            }
        }
    }
    Ok(())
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
