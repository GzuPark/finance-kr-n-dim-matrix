use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Map, Value};

use crate::cell::{CellQuery, CellResult, ValidCell, has_own_rule, resolve, select};
use crate::decimal::{Decimal, RateSum};
use crate::diff::{self, DiffQuery, DiffResult};
use crate::error::{DataError, DataProblem, IdKind, Origin, Place, QueryError, QueryProblem};
use crate::grid::{self, DiffGridQuery, GridQuery, GridResult, RuledMetricsQuery};
use crate::rule::Rule;
use crate::taxonomy::{Member, Metric, Taxonomy};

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

impl Matrix {
    pub fn new(input: &DatasetText<'_>) -> Result<Matrix, DataError> {
        let mut problems = Vec::new();
        let taxonomy = keep(read_taxonomy(input.taxonomy), &mut problems);
        let source_list = keep(
            read_one(&Origin::Sources, input.sources, "sources", Record::read),
            &mut problems,
        );
        let mut rule_files: Vec<&(&str, &str)> = input.rules.iter().collect();
        rule_files.sort();
        let rule_lists: Vec<(&str, Vec<Rule>)> = rule_files
            .into_iter()
            .filter_map(|(name, text)| {
                let origin = Origin::Rules {
                    label: (*name).to_owned(),
                };
                keep(read_one(&origin, text, "rules", Rule::read), &mut problems)
                    .map(|rules| (*name, rules))
            })
            .collect();
        if let Some(taxonomy) = &taxonomy {
            for (kind, ids) in [
                (IdKind::Account, member_ids(taxonomy.accounts())),
                (IdKind::Product, member_ids(taxonomy.products())),
                (
                    IdKind::Metric,
                    taxonomy.metrics().iter().map(Metric::id).collect(),
                ),
                (IdKind::Component, member_ids(taxonomy.components())),
            ] {
                problems.extend(duplicates(
                    kind,
                    ids.into_iter().map(|id| (Origin::Taxonomy, id)),
                ));
            }
        }
        if let Some(list) = &source_list {
            problems.extend(duplicates(
                IdKind::Source,
                list.iter()
                    .map(|record| (Origin::Sources, record.id.as_str())),
            ));
        }
        problems.extend(duplicates(
            IdKind::Rule,
            rule_lists.iter().flat_map(|(name, rules)| {
                rules.iter().map(move |rule| {
                    let origin = Origin::Rules {
                        label: (*name).to_owned(),
                    };
                    (origin, rule.id.as_str())
                })
            }),
        ));
        if let Some(taxonomy) = &taxonomy {
            problems.extend(unknown_components(taxonomy.components(), &rule_lists));
        }
        problems.extend(unsupported_rates(&rule_lists));
        problems.extend(unsupported_rate_sums(&rule_lists));
        let (Some(taxonomy), Some(source_list), true) =
            (taxonomy, source_list, problems.is_empty())
        else {
            return Err(DataError::new(problems));
        };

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

    /// The rule with this ID, as recorded in its file. An ID no file has is
    /// a `QueryError`.
    pub fn rule(&self, id: &str) -> Result<&Value, QueryError> {
        self.rule_index
            .get(id)
            .and_then(|index| self.rules.get(*index))
            .map(|rule| &rule.recorded)
            .ok_or_else(|| unknown(IdKind::Rule, id))
    }

    /// Whether the rule with this ID is a proposal or a passed bill, as
    /// `cell` decides it. An ID no file has is a `QueryError`, as in `rule`.
    pub fn pending(&self, id: &str) -> Result<bool, QueryError> {
        self.rule_index
            .get(id)
            .and_then(|index| self.rules.get(*index))
            .map(|rule| rule.pending)
            .ok_or_else(|| unknown(IdKind::Rule, id))
    }

    /// The source with this ID, as recorded in the sources file. An ID the
    /// file lacks is a `QueryError`.
    pub fn source(&self, id: &str) -> Result<&Value, QueryError> {
        self.sources
            .get(id)
            .ok_or_else(|| unknown(IdKind::Source, id))
    }

    /// The rules that apply to one cell, as `docs/data/QUERY.md` selects them.
    /// A query the document calls 잘못된 입력 is a `QueryError` instead.
    pub fn cell(&self, query: &CellQuery<'_>) -> Result<CellResult, QueryError> {
        Ok(resolve(select(
            &self.rules,
            &ValidCell::parse(&self.taxonomy, query)?,
        )))
    }

    /// Whether a rule of the queried metric applies to the cell, chosen as
    /// `cell` chooses rules but counting one an ineligible combination hides.
    /// A query the document calls 잘못된 입력 is a `QueryError` instead.
    pub fn ruled(&self, query: &CellQuery<'_>) -> Result<bool, QueryError> {
        Ok(has_own_rule(
            &self.rules,
            &ValidCell::parse(&self.taxonomy, query)?,
        ))
    }

    /// The metrics to keep in the cube and the table: those with a rule of
    /// their own in some cell of the included accounts, in taxonomy order.
    pub fn ruled_metrics(&self, query: &RuledMetricsQuery<'_>) -> Result<Vec<&str>, QueryError> {
        grid::ruled_metrics(&self.taxonomy, &self.rules, query)
    }

    /// Many cells of one date at once, each as `cell` answers it.
    pub fn grid(&self, query: &GridQuery<'_>) -> Result<GridResult<CellResult>, QueryError> {
        grid::grid(&self.taxonomy, &self.rules, query)
    }

    /// Many cells compared between two dates at once, each as `diff`
    /// compares it. The TypeScript engine's `diffGrid`.
    pub fn diff_grid(
        &self,
        query: &DiffGridQuery<'_>,
    ) -> Result<GridResult<DiffResult>, QueryError> {
        grid::diff_grid(&self.taxonomy, &self.rules, query)
    }

    /// How one cell differs between two dates, as `docs/data/QUERY.md`
    /// "두 날짜 비교" says. A query the document calls 잘못된 입력 is a
    /// `QueryError` instead.
    pub fn diff(&self, query: &DiffQuery<'_>) -> Result<DiffResult, QueryError> {
        let (from, to) = diff::parse(&self.taxonomy, query)?;
        Ok(DiffResult::new(
            select(&self.rules, &from),
            select(&self.rules, &to),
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

fn member_ids(members: &[Member]) -> Vec<&str> {
    members.iter().map(Member::id).collect()
}

/// The read value, or `None` after moving its problems into `problems`.
fn keep<T>(read: Result<T, Vec<DataProblem>>, problems: &mut Vec<DataProblem>) -> Option<T> {
    read.map_err(|found| problems.extend(found)).ok()
}

/// Each ID that appears more than once among `ids`, with every input it
/// appears in.
fn duplicates<'a>(kind: IdKind, ids: impl Iterator<Item = (Origin, &'a str)>) -> Vec<DataProblem> {
    let mut origins: BTreeMap<&str, Vec<Origin>> = BTreeMap::new();
    for (origin, id) in ids {
        origins.entry(id).or_default().push(origin);
    }
    origins
        .into_iter()
        .filter(|(_, found)| found.len() > 1)
        .map(|(id, origins)| DataProblem::DuplicateId {
            kind,
            id: id.to_owned(),
            origins,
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
                origin: Origin::Rules {
                    label: name.to_owned(),
                },
                rule: rule.id.clone(),
                component,
            })
        })
        .collect()
}

fn unsupported_rates(rule_lists: &[(&str, Vec<Rule>)]) -> Vec<DataProblem> {
    let mut rules: Vec<(&str, &Rule)> = rule_lists
        .iter()
        .flat_map(|(name, rules)| rules.iter().map(move |rule| (*name, rule)))
        .filter(|(_, rule)| {
            rule.rate_text()
                .is_some_and(|text| Decimal::rate(text).is_none())
        })
        .collect();
    rules.sort_by_key(|(name, rule)| (rule.id.as_str(), *name));
    rules
        .into_iter()
        .map(|(name, rule)| DataProblem::UnsupportedRate {
            origin: Origin::Rules {
                label: name.to_owned(),
            },
            rule: rule.id.clone(),
        })
        .collect()
}

/// Cells whose rates, from every rule that could answer them whatever the
/// date or flags, add up past the limit. Rates already unsupported on their
/// own are left out, and a rule ID repeated across files counts once, since
/// `DuplicateId` already reports it.
fn unsupported_rate_sums(rule_lists: &[(&str, Vec<Rule>)]) -> Vec<DataProblem> {
    let mut sums: BTreeMap<(&str, Option<&str>, &str), RateSum> = BTreeMap::new();
    let mut counted = BTreeSet::new();
    for rule in rule_lists.iter().flat_map(|(_, rules)| rules) {
        if !counted.insert(rule.id.as_str()) {
            continue;
        }
        let Some(rate) = rule.rate_text().and_then(Decimal::rate) else {
            continue;
        };
        let products: BTreeSet<Option<&str>> = match &rule.products {
            Some(products) => products
                .iter()
                .map(|product| Some(product.as_str()))
                .collect(),
            None => BTreeSet::from([None]),
        };
        let accounts: BTreeSet<&str> = rule.accounts.iter().map(String::as_str).collect();
        for account in accounts {
            for product in &products {
                sums.entry((account, *product, &rule.metric))
                    .or_default()
                    .include(rate);
            }
        }
    }
    sums.into_iter()
        .filter(|(_, sum)| !sum.within_limit())
        .map(
            |((account, product, metric), _)| DataProblem::UnsupportedRateSum {
                account: account.to_owned(),
                product: product.map(str::to_owned),
                metric: metric.to_owned(),
            },
        )
        .collect()
}

/// Reads the taxonomy file, reporting the first unreadable item of each list.
fn read_taxonomy(text: &str) -> Result<Taxonomy, Vec<DataProblem>> {
    let origin = Origin::Taxonomy;
    let mut file = read_file(&origin, text)?;
    let mut problems = Vec::new();
    let accounts = keep(
        read_list(&origin, &mut file, "accounts", Member::read),
        &mut problems,
    );
    let products = keep(
        read_list(&origin, &mut file, "products", Member::read),
        &mut problems,
    );
    let metrics = keep(
        read_list(&origin, &mut file, "metrics", Metric::read),
        &mut problems,
    );
    let components = keep(
        read_list(&origin, &mut file, "components", Member::read),
        &mut problems,
    );
    match (accounts, products, metrics, components) {
        (Some(accounts), Some(products), Some(metrics), Some(components)) => {
            Ok(Taxonomy::new(accounts, products, metrics, components))
        }
        _ => Err(problems),
    }
}

/// Reads a file that holds one list under `key`.
fn read_one<T>(
    origin: &Origin,
    text: &str,
    key: &str,
    read: fn(Value) -> Option<T>,
) -> Result<Vec<T>, Vec<DataProblem>> {
    read_list(origin, &mut read_file(origin, text)?, key, read)
}

/// The file as a JSON object whose `schema_version` is 1.
fn read_file(origin: &Origin, text: &str) -> Result<Map<String, Value>, Vec<DataProblem>> {
    let file: Value = serde_json::from_str(text).map_err(|parse| {
        vec![DataProblem::InvalidJson {
            origin: origin.clone(),
            message: parse.to_string(),
        }]
    })?;
    let Value::Object(file) = file else {
        return Err(vec![malformed(origin, Place::File)]);
    };
    if !file.get("schema_version").is_some_and(is_one) {
        return Err(vec![DataProblem::UnsupportedVersion {
            origin: origin.clone(),
        }]);
    }
    Ok(file)
}

/// Takes out the list under `key`, reading each item with `read`. The first
/// item `read` rejects is the problem.
fn read_list<T>(
    origin: &Origin,
    file: &mut Map<String, Value>,
    key: &str,
    read: fn(Value) -> Option<T>,
) -> Result<Vec<T>, Vec<DataProblem>> {
    let Some(Value::Array(items)) = file.remove(key) else {
        return Err(vec![malformed(
            origin,
            Place::List {
                key: key.to_owned(),
            },
        )]);
    };
    items
        .into_iter()
        .enumerate()
        .map(|(index, item)| {
            read(item).ok_or_else(|| {
                vec![malformed(
                    origin,
                    Place::Item {
                        key: key.to_owned(),
                        index,
                    },
                )]
            })
        })
        .collect()
}

fn malformed(origin: &Origin, place: Place) -> DataProblem {
    DataProblem::MalformedFile {
        origin: origin.clone(),
        place,
    }
}

/// Reads the version as a JSON number, like `JSON.parse` and the schema
/// check do, so `1.0` and values that round to 1 are version 1.
fn is_one(version: &Value) -> bool {
    version.as_f64() == Some(1.0)
}

fn unknown(kind: IdKind, id: &str) -> QueryError {
    QueryError::new(vec![QueryProblem::UnknownId {
        kind,
        id: id.to_owned(),
    }])
}
