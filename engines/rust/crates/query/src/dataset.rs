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
        let mut problems = Vec::new();
        let taxonomy = keep(
            read_lists("taxonomy", input.taxonomy, TAXONOMY_LISTS, &["id", "name"]),
            &mut problems,
        );
        let source_list = keep(
            read_lists("sources", input.sources, ["sources"], &["id"]),
            &mut problems,
        );
        let mut rule_files: Vec<&(&str, &str)> = input.rules.iter().collect();
        rule_files.sort_by(|left, right| left.0.cmp(right.0));
        let rule_lists: Vec<(&str, Vec<Value>)> = rule_files
            .into_iter()
            .filter_map(|(name, text)| {
                keep(read_lists(name, text, ["rules"], &["id"]), &mut problems)
                    .map(|[items]| (*name, items))
            })
            .collect();
        let (Some(taxonomy), Some([source_list]), true) =
            (taxonomy, source_list, problems.is_empty())
        else {
            return Err(DataError::new(problems));
        };

        let mut rules = BTreeMap::new();
        for (name, items) in rule_lists {
            index(name, items, &mut rules)?;
        }
        let mut sources = BTreeMap::new();
        index("sources", source_list, &mut sources)?;
        Ok(Matrix {
            taxonomy: Taxonomy::from_lists(taxonomy),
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

/// The read value, or `None` after moving its problems into `problems`.
fn keep<T>(read: Result<T, Vec<DataProblem>>, problems: &mut Vec<DataProblem>) -> Option<T> {
    read.map_err(|found| problems.extend(found)).ok()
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
