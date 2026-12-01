#![allow(dead_code, reason = "each test file uses part of the shared helpers")]

use std::rc::Rc;

use matrix_query::{DatasetText, Matrix};

const TAXONOMY: &str = r#"{
  "schema_version": 1,
  "accounts": [
    { "id": "general", "name": "일반" },
    { "id": "pension", "name": "연금" },
    { "id": "isa", "name": "ISA" }
  ],
  "products": [
    { "id": "stock", "name": "주식" },
    { "id": "bond", "name": "채권" }
  ],
  "metrics": [
    { "id": "tax", "name": "세금", "scope": "combination" }
  ],
  "components": [
    { "id": "income_tax", "name": "소득세" }
  ]
}"#;

/// A `tax` rule of `general` and `stock`, and two of `pension` and `bond`:
/// one by default and one in the situation `pension_over_threshold_separate`.
/// `isa` has no rule, so the default accounts leave it out.
const RULES: &str = r#"{
  "schema_version": 1,
  "rules": [
    {
      "id": "tax_a001",
      "accounts": ["general"],
      "products": ["stock"],
      "metric": "tax",
      "state": "value",
      "value": { "type": "rate", "rate": "0.1", "base": "dividend" },
      "effective_from": "2020-01-01",
      "effective_to": null,
      "date_basis": "trade_date",
      "legal_status": "enacted",
      "review_status": "verified"
    },
    {
      "id": "tax_a002",
      "accounts": ["pension"],
      "products": ["bond"],
      "metric": "tax",
      "component": "income_tax",
      "state": "value",
      "value": { "type": "rate", "rate": "0.2", "base": "dividend" },
      "effective_from": "2020-01-01",
      "effective_to": null,
      "date_basis": "trade_date",
      "legal_status": "enacted",
      "review_status": "verified"
    },
    {
      "id": "tax_a003",
      "accounts": ["pension"],
      "products": ["bond"],
      "metric": "tax",
      "component": "income_tax",
      "situation": "pension_over_threshold_separate",
      "state": "value",
      "value": { "type": "rate", "rate": "0.15", "base": "dividend" },
      "effective_from": "2020-01-01",
      "effective_to": null,
      "date_basis": "trade_date",
      "legal_status": "enacted",
      "review_status": "verified"
    }
  ]
}"#;

pub const DATE: &str = "2026-01-01";

pub fn matrix() -> Result<Rc<Matrix>, String> {
    Matrix::new(&DatasetText {
        taxonomy: TAXONOMY,
        sources: r#"{ "schema_version": 1, "sources": [] }"#,
        rules: vec![("rules.json", RULES)],
    })
    .map(Rc::new)
    .map_err(|error| error.to_string())
}
