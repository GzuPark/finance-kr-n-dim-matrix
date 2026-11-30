use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

use crate::cell::{CellQuery, CellResult, ValidCell, resolve};
use crate::error::{DataError, DataProblem, IdKind, Place, QueryError};
use crate::rule::Rule;
use crate::taxonomy::{Member, Taxonomy};

/// The files the caller read, as text. `rules` pairs a name the caller chose
/// (usually the file name) with that file's text.
pub struct DatasetText<'a> {
    pub taxonomy: &'a str,
    pub sources: &'a str,
    pub rules: Vec<(&'a str, &'a str)>,
}

pub struct Matrix {
    taxonomy: Taxonomy,
    /// In listing order: no component first, then the taxonomy's component
    /// order, current before pending, then rule ID.
    rules: Vec<Rule>,
    rule_index: BTreeMap<String, usize>,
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
            read_lists("taxonomy", input.taxonomy, TAXONOMY_LISTS, Member::read),
            &mut problems,
        );
        let source_list = keep(
            read_lists("sources", input.sources, ["sources"], Record::read),
            &mut problems,
        );
        let mut rule_files: Vec<&(&str, &str)> = input.rules.iter().collect();
        rule_files.sort();
        let rule_lists: Vec<(&str, Vec<Rule>)> = rule_files
            .into_iter()
            .filter_map(|(name, text)| {
                keep(read_lists(name, text, ["rules"], Rule::read), &mut problems)
                    .map(|[rules]| (*name, rules))
            })
            .collect();
        if let Some(lists) = &taxonomy {
            for (kind, list) in TAXONOMY_KINDS.into_iter().zip(lists) {
                problems.extend(duplicates(
                    kind,
                    list.iter().map(|member| ("taxonomy", member.id())),
                ));
            }
        }
        if let Some([list]) = &source_list {
            problems.extend(duplicates(
                IdKind::Source,
                list.iter().map(|record| ("sources", record.id.as_str())),
            ));
        }
        problems.extend(duplicates(
            IdKind::Rule,
            rule_lists
                .iter()
                .flat_map(|(name, rules)| rules.iter().map(move |rule| (*name, rule.id.as_str()))),
        ));
        if let Some([_, _, _, components]) = &taxonomy {
            problems.extend(unknown_components(components, &rule_lists));
        }
        let (Some(taxonomy), Some([source_list]), true) =
            (taxonomy, source_list, problems.is_empty())
        else {
            return Err(DataError::new(problems));
        };

        let taxonomy = Taxonomy::from_lists(taxonomy);
        let rules = in_listing_order(
            &taxonomy,
            rule_lists.into_iter().flat_map(|(_, rules)| rules),
        );
        Ok(Matrix {
            rule_index: rules
                .iter()
                .enumerate()
                .map(|(index, rule)| (rule.id.clone(), index))
                .collect(),
            rules,
            taxonomy,
            sources: source_list
                .into_iter()
                .map(|record| (record.id, record.value))
                .collect(),
        })
    }

    pub fn taxonomy(&self) -> &Taxonomy {
        &self.taxonomy
    }

    /// The rule with this ID, as recorded in its file.
    pub fn rule(&self, id: &str) -> Option<&Value> {
        self.rule_index
            .get(id)
            .and_then(|index| self.rules.get(*index))
            .map(|rule| &rule.recorded)
    }

    /// The source with this ID, as recorded in the sources file.
    pub fn source(&self, id: &str) -> Option<&Value> {
        self.sources.get(id)
    }

    /// The rules that apply to one cell, as `docs/data/QUERY.md` selects them.
    /// A query the document calls 잘못된 입력 is a `QueryError` instead.
    pub fn cell(&self, query: &CellQuery<'_>) -> Result<CellResult, QueryError> {
        Ok(resolve(
            self.rules.iter(),
            &ValidCell::parse(&self.taxonomy, query)?,
        ))
    }
}

/// A source as recorded, read only if it is an object with a string `id`.
struct Record {
    id: String,
    value: Value,
}

impl Record {
    fn read(value: Value) -> Option<Record> {
        let id = value.get("id")?.as_str()?.to_owned();
        Some(Record { id, value })
    }
}

/// `docs/data/QUERY.md`'s listing order, which every query keeps.
fn in_listing_order(taxonomy: &Taxonomy, rules: impl Iterator<Item = Rule>) -> Vec<Rule> {
    let rank: BTreeMap<&str, usize> = taxonomy
        .components()
        .iter()
        .enumerate()
        .map(|(index, component)| (component.id(), index))
        .collect();
    let mut rules: Vec<Rule> = rules.collect();
    rules.sort_by(|left, right| {
        let key = |rule: &Rule| {
            (
                rule.component
                    .as_deref()
                    .and_then(|component| rank.get(component).copied()),
                rule.pending,
            )
        };
        key(left)
            .cmp(&key(right))
            .then_with(|| left.id.cmp(&right.id))
    });
    rules
}

/// The read value, or `None` after moving its problems into `problems`.
fn keep<T>(read: Result<T, Vec<DataProblem>>, problems: &mut Vec<DataProblem>) -> Option<T> {
    read.map_err(|found| problems.extend(found)).ok()
}

/// Each ID that appears more than once among `ids`, with every input it
/// appears in.
fn duplicates<'a>(kind: IdKind, ids: impl Iterator<Item = (&'a str, &'a str)>) -> Vec<DataProblem> {
    let mut inputs: BTreeMap<&str, Vec<String>> = BTreeMap::new();
    for (input, id) in ids {
        inputs.entry(id).or_default().push(input.to_owned());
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

/// Each rule whose `component` is not one of the taxonomy's components, in
/// rule ID order.
fn unknown_components(components: &[Member], rule_lists: &[(&str, Vec<Rule>)]) -> Vec<DataProblem> {
    let known: BTreeSet<&str> = components.iter().map(Member::id).collect();
    let mut rules: Vec<(&str, &Rule)> = rule_lists
        .iter()
        .flat_map(|(name, rules)| rules.iter().map(move |rule| (*name, rule)))
        .collect();
    rules.sort_by_key(|(name, rule)| (rule.id.as_str(), *name));
    rules
        .into_iter()
        .filter_map(|(name, rule)| {
            let component = match rule.recorded.get("component")? {
                Value::String(text) if known.contains(text.as_str()) => return None,
                Value::String(text) => text.clone(),
                other => other.to_string(),
            };
            Some(DataProblem::UnknownComponent {
                input: name.to_owned(),
                rule: rule.id.clone(),
                component,
            })
        })
        .collect()
}

/// Reads one file and takes out the lists under `keys`, reading each item
/// with `read`. The first item `read` rejects in a list is a problem.
fn read_lists<T, const N: usize>(
    input: &str,
    text: &str,
    keys: [&str; N],
    read: fn(Value) -> Option<T>,
) -> Result<[Vec<T>; N], Vec<DataProblem>> {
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
    let lists = keys.map(|key| {
        let Some(Value::Array(items)) = file.remove(key) else {
            problems.push(malformed(Place::List {
                key: key.to_owned(),
            }));
            return Vec::new();
        };
        let mut read_items = Vec::with_capacity(items.len());
        for (index, item) in items.into_iter().enumerate() {
            let Some(read_item) = read(item) else {
                problems.push(malformed(Place::Item {
                    key: key.to_owned(),
                    index,
                }));
                break;
            };
            read_items.push(read_item);
        }
        read_items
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
