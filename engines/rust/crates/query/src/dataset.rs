use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

use crate::error::{DataError, DataProblem, IdKind, Place};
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
const TAXONOMY_KINDS: [IdKind; 4] = [
    IdKind::Account,
    IdKind::Product,
    IdKind::Metric,
    IdKind::Component,
];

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
        rule_files.sort();
        let rule_lists: Vec<(&str, Vec<Value>)> = rule_files
            .into_iter()
            .filter_map(|(name, text)| {
                keep(read_lists(name, text, ["rules"], &["id"]), &mut problems)
                    .map(|[items]| (*name, items))
            })
            .collect();
        if let Some(lists) = &taxonomy {
            for (kind, list) in TAXONOMY_KINDS.into_iter().zip(lists) {
                problems.extend(duplicates(kind, list.iter().map(|item| ("taxonomy", item))));
            }
        }
        if let Some([list]) = &source_list {
            problems.extend(duplicates(
                IdKind::Source,
                list.iter().map(|item| ("sources", item)),
            ));
        }
        problems.extend(duplicates(
            IdKind::Rule,
            rule_lists
                .iter()
                .flat_map(|(name, items)| items.iter().map(move |item| (*name, item))),
        ));
        if let Some([_, _, _, components]) = &taxonomy {
            problems.extend(unknown_components(components, &rule_lists));
        }
        let (Some(taxonomy), Some([source_list]), true) =
            (taxonomy, source_list, problems.is_empty())
        else {
            return Err(DataError::new(problems));
        };

        Ok(Matrix {
            taxonomy: Taxonomy::from_lists(taxonomy),
            rules: by_id(rule_lists.into_iter().flat_map(|(_, items)| items)),
            sources: by_id(source_list),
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

/// Items whose string `id` was already checked, keyed by that ID.
fn by_id(items: impl IntoIterator<Item = Value>) -> BTreeMap<String, Value> {
    items
        .into_iter()
        .map(|item| (id_of(&item).to_owned(), item))
        .collect()
}

/// Each ID that appears more than once among `items`, with every input it
/// appears in.
fn duplicates<'a>(
    kind: IdKind,
    items: impl Iterator<Item = (&'a str, &'a Value)>,
) -> Vec<DataProblem> {
    let mut inputs: BTreeMap<&str, Vec<String>> = BTreeMap::new();
    for (input, item) in items {
        inputs
            .entry(id_of(item))
            .or_default()
            .push(input.to_owned());
    }
    inputs
        .into_iter()
        .filter(|(_, found)| found.len() > 1)
        .map(|(id, inputs)| DataProblem::DuplicateId {
            kind,
            id: id.to_owned(),
            inputs,
        })
        .collect()
}

/// Each rule whose `component` is not one of the taxonomy's components.
fn unknown_components(components: &[Value], rule_lists: &[(&str, Vec<Value>)]) -> Vec<DataProblem> {
    let known: BTreeSet<&str> = components.iter().map(id_of).collect();
    let mut rules: Vec<(&str, &Value)> = rule_lists
        .iter()
        .flat_map(|(name, rules)| rules.iter().map(move |rule| (*name, rule)))
        .collect();
    rules.sort_by_key(|(name, rule)| (id_of(rule), *name));
    rules
        .into_iter()
        .filter_map(|(name, rule)| {
            let component = match rule.get("component")? {
                Value::String(text) if known.contains(text.as_str()) => return None,
                Value::String(text) => text.clone(),
                other => other.to_string(),
            };
            Some(DataProblem::UnknownComponent {
                input: name.to_owned(),
                rule: id_of(rule).to_owned(),
                component,
            })
        })
        .collect()
}

fn id_of(item: &Value) -> &str {
    item.get("id").and_then(Value::as_str).unwrap_or_default()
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
    if !file.get("schema_version").is_some_and(is_one) {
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

/// Reads the version as a JSON number, like `JSON.parse` and the schema
/// check do, so `1.0` and values that round to 1 are version 1.
fn is_one(version: &Value) -> bool {
    version.as_f64() == Some(1.0)
}

fn readable(item: &Value, fields: &[&str]) -> bool {
    fields
        .iter()
        .all(|field| item.get(field).is_some_and(Value::is_string))
}
