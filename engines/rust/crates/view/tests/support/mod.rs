#![allow(dead_code, reason = "each test file uses part of the shared helpers")]

use matrix_query::{CellQuery, DatasetText, Matrix};
use matrix_view::{CellValue, Situation, cell_value};
use serde_json::{Value, json};

const TAXONOMY: &str = r#"{
  "schema_version": 1,
  "accounts": [
    { "id": "general", "name": "일반" },
    { "id": "pension", "name": "연금" }
  ],
  "products": [
    { "id": "stock", "name": "주식" },
    { "id": "bond", "name": "채권" },
    { "id": "fund", "name": "펀드" }
  ],
  "metrics": [
    { "id": "eligibility", "name": "거래 가능 여부", "scope": "combination" },
    { "id": "tax", "name": "세금", "scope": "combination" },
    { "id": "fee", "name": "수수료", "scope": "combination" },
    { "id": "limit", "name": "한도", "scope": "account" }
  ],
  "components": [
    { "id": "income_tax", "name": "소득세" },
    { "id": "local_income_tax", "name": "지방소득세" },
    { "id": "foreign_withholding_tax", "name": "외국 원천징수세" },
    { "id": "foreign_tax_credit", "name": "외국납부세액 차감" }
  ]
}"#;

/// A current, verified rule of the `tax` cell, with `fields` set on top.
pub fn rule(id: &str, fields: Value) -> Value {
    let mut rule = json!({
        "id": id,
        "accounts": ["general"],
        "products": ["stock"],
        "metric": "tax",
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

pub fn rate(rate: &str, base: &str) -> Value {
    json!({ "state": "value", "value": { "type": "rate", "rate": rate, "base": base } })
}

/// What the `tax` cell shows, as the contract cases write it, with pending
/// rules included.
pub fn shown(rules: &[Value], situation: Option<Situation>) -> Result<Value, String> {
    shown_in("tax", rules, situation)
}

pub fn shown_in(
    metric: &str,
    rules: &[Value],
    situation: Option<Situation>,
) -> Result<Value, String> {
    serde_json::to_value(value_in(metric, rules, situation)?).map_err(|error| error.to_string())
}

/// The value of the `tax` cell, with pending rules included.
pub fn value_of(rules: &[Value], situation: Option<Situation>) -> Result<CellValue, String> {
    value_in("tax", rules, situation)
}

fn value_in(
    metric: &str,
    rules: &[Value],
    situation: Option<Situation>,
) -> Result<CellValue, String> {
    let matrix = matrix(rules)?;
    let query = CellQuery {
        date: "2026-01-01",
        account: "general",
        product: Some("stock"),
        metric,
        include_pending: true,
        include_unverified: false,
    };
    cell_value(&matrix, &query, situation).map_err(|error| error.to_string())
}

/// The small taxonomy of these tests with `rules` in one file.
pub fn matrix(rules: &[Value]) -> Result<Matrix, String> {
    let text = json!({ "schema_version": 1, "rules": rules }).to_string();
    Matrix::new(&DatasetText {
        taxonomy: TAXONOMY,
        sources: r#"{ "schema_version": 1, "sources": [] }"#,
        rules: vec![("rules.json", &text)],
    })
    .map_err(|error| error.to_string())
}

pub struct Files {
    pub taxonomy: String,
    pub sources: String,
    pub rules: Vec<(String, String)>,
}

impl Files {
    /// Every date a rule of the files starts or ends on.
    pub fn rule_dates(&self) -> Result<Vec<String>, String> {
        let mut dates = Vec::new();
        for (name, text) in &self.rules {
            let file: Value =
                serde_json::from_str(text).map_err(|error| format!("{name}: {error}"))?;
            let rules = file
                .get("rules")
                .and_then(Value::as_array)
                .ok_or(format!("{name}: no rules list"))?;
            for rule in rules {
                for key in ["effective_from", "effective_to"] {
                    if let Some(date) = rule.get(key).and_then(Value::as_str) {
                        dates.push(date.to_owned());
                    }
                }
            }
        }
        dates.sort();
        dates.dedup();
        Ok(dates)
    }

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
}

/// The fixed dataset of the contract cases, `tests/contract/data`.
pub fn contract_files() -> Result<Files, String> {
    files("tests/contract/data")
}

/// The dataset in `dir`, relative to the repository root.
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

/// The cases of `tests/contract/cases.json` whose query has this `type`.
pub fn contract_cases(kind: &str) -> Result<Vec<Value>, String> {
    let path = repository_root().join("tests/contract/cases.json");
    let file: Value = serde_json::from_str(&read(&path)?).map_err(|error| error.to_string())?;
    Ok(file
        .get("cases")
        .and_then(Value::as_array)
        .ok_or("cases.json: no cases list")?
        .iter()
        .filter(|case| {
            case.get("query")
                .and_then(|query| query.get("type"))
                .and_then(Value::as_str)
                == Some(kind)
        })
        .cloned()
        .collect())
}

fn read(path: &std::path::Path) -> Result<String, String> {
    std::fs::read_to_string(path).map_err(|error| format!("{}: {error}", path.display()))
}

fn repository_root() -> std::path::PathBuf {
    std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../..")
}

/// The rate bases `schemas/rules.schema.json` allows.
pub fn schema_bases() -> Result<Vec<String>, String> {
    let path = repository_root().join("schemas/rules.schema.json");
    let schema: Value = serde_json::from_str(&read(&path)?).map_err(|error| error.to_string())?;
    schema
        .pointer("/$defs/rate/properties/base/enum")
        .and_then(Value::as_array)
        .ok_or("rules.schema.json: no base list")?
        .iter()
        .map(|base| {
            base.as_str()
                .map(str::to_owned)
                .ok_or("base is not a string".to_owned())
        })
        .collect()
}
