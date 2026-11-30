use std::collections::BTreeMap;
use std::collections::btree_map::Entry;

use serde_json::Value;

use crate::error::{DataError, DataProblem};
use crate::taxonomy::Taxonomy;

/// The files the caller read, as text. `rules` pairs a name the caller chose
/// (usually the file name) with that file's text.
pub struct DatasetText<'a> {
    pub taxonomy: &'a str,
    pub sources: &'a str,
    pub rules: Vec<(&'a str, &'a str)>,
}

pub struct Matrix {
    taxonomy: Taxonomy,
    rules: BTreeMap<String, Value>,
    sources: BTreeMap<String, Value>,
}

impl Matrix {
    pub fn new(input: &DatasetText<'_>) -> Result<Matrix, DataError> {
        let mut rules = BTreeMap::new();
        for (name, text) in &input.rules {
            let [items] = read_lists(name, text, ["rules"])?;
            index(name, items, &mut rules)?;
        }
        let mut sources = BTreeMap::new();
        let [items] = read_lists("sources", input.sources, ["sources"])?;
        index("sources", items, &mut sources)?;
        let lists = read_lists(
            "taxonomy",
            input.taxonomy,
            ["accounts", "products", "metrics", "components"],
        )?;
        let taxonomy = Taxonomy::from_lists(lists)
            .ok_or_else(|| error("taxonomy", "a member has no string id or name"))?;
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

/// Reads one file and takes out the lists under `keys`.
fn read_lists<const N: usize>(
    input: &str,
    text: &str,
    keys: [&str; N],
) -> Result<[Vec<Value>; N], DataError> {
    let mut file: Value = serde_json::from_str(text).map_err(|parse| {
        DataError::new(vec![DataProblem::InvalidJson {
            input: input.to_owned(),
            message: parse.to_string(),
        }])
    })?;
    if file.get("schema_version") != Some(&Value::from(1)) {
        return Err(DataError::new(vec![DataProblem::UnsupportedVersion {
            input: input.to_owned(),
        }]));
    }
    let lists = keys.map(|key| match file.get_mut(key).map(Value::take) {
        Some(Value::Array(items)) => Some(items),
        _ => None,
    });
    if let Some((key, _)) = keys.iter().zip(&lists).find(|(_, list)| list.is_none()) {
        return Err(error(input, &format!("no {key} list")));
    }
    Ok(lists.map(Option::unwrap_or_default))
}

fn error(input: &str, message: &str) -> DataError {
    DataError::new(vec![DataProblem::Unreadable {
        input: input.to_owned(),
        message: message.to_owned(),
    }])
}
