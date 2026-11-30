#![allow(dead_code, reason = "each test file uses part of the shared helpers")]

use matrix_query::{CellQuery, DatasetText, Matrix};
use matrix_view::{Situation, cell_value};
use serde_json::{Value, json};

const TAXONOMY: &str = r#"{
  "schema_version": 1,
  "accounts": [{ "id": "general", "name": "일반" }],
  "products": [{ "id": "stock", "name": "주식" }],
  "metrics": [
    { "id": "eligibility", "name": "거래 가능 여부", "scope": "combination" },
    { "id": "tax", "name": "세금", "scope": "combination" }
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
/// rules included. `null` while steps 7 and 8 are still to come.
pub fn shown(rules: &[Value], situation: Option<Situation>) -> Result<Value, String> {
    shown_in("tax", rules, situation)
}

pub fn shown_in(
    metric: &str,
    rules: &[Value],
    situation: Option<Situation>,
) -> Result<Value, String> {
    let text = json!({ "schema_version": 1, "rules": rules }).to_string();
    let matrix = Matrix::new(&DatasetText {
        taxonomy: TAXONOMY,
        sources: r#"{ "schema_version": 1, "sources": [] }"#,
        rules: vec![("rules.json", &text)],
    })
    .map_err(|error| error.to_string())?;
    let query = CellQuery {
        date: "2026-01-01",
        account: "general",
        product: Some("stock"),
        metric,
        include_pending: true,
        include_unverified: false,
    };
    let value = cell_value(&matrix, &query, situation).map_err(|error| error.to_string())?;
    serde_json::to_value(value).map_err(|error| error.to_string())
}
