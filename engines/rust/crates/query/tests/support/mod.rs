#![allow(dead_code, reason = "each test file uses part of the shared helpers")]

use std::path::{Path, PathBuf};

use matrix_query::DatasetText;
use serde_json::Value;

pub struct Files {
    pub taxonomy: String,
    pub sources: String,
    pub rules: Vec<(String, String)>,
}

impl Files {
    pub fn input(&self) -> DatasetText<'_> {
        DatasetText {
            taxonomy: &self.taxonomy,
            sources: &self.sources,
            rules: self
                .rules
                .iter()
                .map(|(name, text)| (name.as_str(), text.as_str()))
                .collect(),
        }
    }

    pub fn recorded_rules(&self) -> Result<Vec<Value>, String> {
        let mut rules = Vec::new();
        for (name, text) in &self.rules {
            rules.extend(list(&parse(name, text)?, "rules", name)?);
        }
        Ok(rules)
    }

    pub fn taxonomy_members(&self, key: &str) -> Result<Vec<(String, String)>, String> {
        list(&parse("taxonomy", &self.taxonomy)?, key, "taxonomy")?
            .iter()
            .map(|member| {
                let text = |field: &str| {
                    member
                        .get(field)
                        .and_then(Value::as_str)
                        .map(str::to_owned)
                        .ok_or_else(|| format!("taxonomy {key}: no {field}"))
                };
                Ok((text("id")?, text("name")?))
            })
            .collect()
    }

    pub fn recorded_sources(&self) -> Result<Vec<Value>, String> {
        list(&parse("sources", &self.sources)?, "sources", "sources")
    }
}

/// A rule that has every field a query reads, with `fields` set on top.
pub fn rule(id: &str, fields: Value) -> Value {
    let mut rule = serde_json::json!({
        "id": id,
        "accounts": ["general"],
        "metric": "sell_transaction_tax",
        "state": "unknown",
        "effective_from": "2020-01-01",
        "effective_to": null,
        "date_basis": "trade_date",
        "legal_status": "enacted",
        "review_status": "verified"
    });
    if let (Some(rule), Some(fields)) = (rule.as_object_mut(), fields.as_object()) {
        rule.extend(fields.clone());
    }
    rule
}

/// The text of a rule file holding `rules`.
pub fn rules_file(rules: &[Value]) -> String {
    serde_json::json!({ "schema_version": 1, "rules": rules }).to_string()
}

/// The cases of `tests/contract/cases.json` whose query has this `type`.
pub fn contract_cases(kind: &str) -> Result<Vec<Value>, String> {
    let path = repository_root().join("tests/contract/cases.json");
    let file = parse("cases.json", &read(&path)?)?;
    Ok(list(&file, "cases", "cases.json")?
        .into_iter()
        .filter(|case| {
            case.get("query")
                .and_then(|query| query.get("type"))
                .and_then(Value::as_str)
                == Some(kind)
        })
        .collect())
}

pub fn files(dir: &str) -> Result<Files, String> {
    let root = repository_root().join(dir);
    let mut rules = Vec::new();
    for entry in std::fs::read_dir(root.join("rules")).map_err(|error| error.to_string())? {
        let path = entry.map_err(|error| error.to_string())?.path();
        if !path.is_file() || path.extension().is_none_or(|extension| extension != "json") {
            continue;
        }
        let name = path
            .file_name()
            .and_then(|name| name.to_str())
            .ok_or_else(|| format!("{}: no file name", path.display()))?
            .to_owned();
        rules.push((name, read(&path)?));
    }
    rules.sort();
    Ok(Files {
        taxonomy: read(&root.join("taxonomy.json"))?,
        sources: read(&root.join("sources.json"))?,
        rules,
    })
}

fn parse(name: &str, text: &str) -> Result<Value, String> {
    serde_json::from_str(text).map_err(|error| format!("{name}: {error}"))
}

fn list(file: &Value, key: &str, name: &str) -> Result<Vec<Value>, String> {
    file.get(key)
        .and_then(Value::as_array)
        .cloned()
        .ok_or_else(|| format!("{name}: no {key} list"))
}

fn read(path: &Path) -> Result<String, String> {
    std::fs::read_to_string(path).map_err(|error| format!("{}: {error}", path.display()))
}

fn repository_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../..")
}
