use std::collections::BTreeMap;
use std::collections::btree_map::Entry;

use serde_json::Value;

use crate::error::{DataError, DataProblem, Place};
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

const TAXONOMY_LISTS: [&str; 4] = ["accounts", "products", "metrics", "components"];

impl Matrix {
    pub fn new(input: &DatasetText<'_>) -> Result<Matrix, DataError> {
        let mut rules = BTreeMap::new();
        for (name, text) in &input.rules {
            let [items] = read_lists(name, text, ["rules"], &["id"]).map_err(DataError::new)?;
            index(name, items, &mut rules)?;
        }
        let mut sources = BTreeMap::new();
        let [items] =
            read_lists("sources", input.sources, ["sources"], &["id"]).map_err(DataError::new)?;
        index("sources", items, &mut sources)?;
        let lists = read_lists("taxonomy", input.taxonomy, TAXONOMY_LISTS, &["id", "name"])
            .map_err(DataError::new)?;
        Ok(Matrix {
            taxonomy: Taxonomy::from_lists(lists),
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

/// Indexes items whose string `id` was already checked.
fn index(
    name: &str,
    items: Vec<Value>,
    by_id: &mut BTreeMap<String, Value>,
) -> Result<(), DataError> {
    for item in items {
        let id = item
            .get("id")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_owned();
        match by_id.entry(id) {
            Entry::Vacant(slot) => {
                slot.insert(item);
            }
            Entry::Occupied(slot) => {
                return Err(DataError::new(vec![DataProblem::Unreadable {
                    input: name.to_owned(),
                    message: format!("duplicate id {}", slot.key()),
                }]));
            }
        }
    }
    Ok(())
}

/// Reads one file and takes out the lists under `keys`. Every item of a list
/// must be an object with a string value for each of `fields`.
fn read_lists<const N: usize>(
    input: &str,
    text: &str,
    keys: [&str; N],
    fields: &[&str],
) -> Result<[Vec<Value>; N], Vec<DataProblem>> {
    let malformed = |place| DataProblem::MalformedFile {
        input: input.to_owned(),
        place,
    };
    let file: Value = serde_json::from_str(text).map_err(|parse| {
        vec![DataProblem::InvalidJson {
            input: input.to_owned(),
            message: parse.to_string(),
        }]
    })?;
    let Value::Object(mut file) = file else {
        return Err(vec![malformed(Place::File)]);
    };
    if file.get("schema_version") != Some(&Value::from(1)) {
        return Err(vec![DataProblem::UnsupportedVersion {
            input: input.to_owned(),
        }]);
    }
    let mut problems = Vec::new();
    let lists = keys.map(|key| match file.remove(key) {
        Some(Value::Array(items)) => {
            if let Some(index) = items.iter().position(|item| !readable(item, fields)) {
                problems.push(malformed(Place::Item {
                    key: key.to_owned(),
                    index,
                }));
            }
            items
        }
        _ => {
            problems.push(malformed(Place::List {
                key: key.to_owned(),
            }));
            Vec::new()
        }
    });
    if problems.is_empty() {
        Ok(lists)
    } else {
        Err(problems)
    }
}

fn readable(item: &Value, fields: &[&str]) -> bool {
    fields
        .iter()
        .all(|field| item.get(field).is_some_and(Value::is_string))
}
