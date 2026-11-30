mod support;

use matrix_query::{CellQuery, Matrix};
use matrix_view::{Situation, cell_value};
use serde_json::Value;

fn text<'a>(query: &'a Value, key: &str) -> Option<&'a str> {
    query.get(key).and_then(Value::as_str)
}

fn flag(query: &Value, key: &str) -> bool {
    query.get(key).and_then(Value::as_bool).unwrap_or(false)
}

/// Whether CELL_VALUE.md 계산 순서 1 to 6 and 8-1, 8-2 decide the case.
/// Steps 7 and 8-3 (#107) are the only ones that show a rate.
fn shows_no_rate(case: &Value) -> bool {
    case.get("expected")
        .and_then(|expected| text(expected, "kind"))
        != Some("rate")
}

#[test]
fn every_display_case_without_a_rate_matches_its_expected_result() {
    let files = support::contract_files().unwrap();
    let matrix = Matrix::new(&files.input()).unwrap();
    let cases: Vec<Value> = support::contract_cases("display")
        .unwrap()
        .into_iter()
        .filter(shows_no_rate)
        .collect();

    let mut mismatches = Vec::new();
    for case in &cases {
        let id = text(case, "id").unwrap();
        let query = case.get("query").unwrap();
        let cell = CellQuery {
            date: text(query, "date").unwrap(),
            account: text(query, "account").unwrap(),
            product: text(query, "product"),
            metric: text(query, "metric").unwrap(),
            include_pending: flag(query, "include_pending"),
            include_unverified: flag(query, "include_unverified"),
        };
        let situation = text(query, "situation").map(|id| Situation::parse(id).unwrap());
        let actual = serde_json::to_value(cell_value(&matrix, &cell, situation).unwrap()).unwrap();
        let expected = case.get("expected").unwrap();
        if &actual != expected {
            mismatches.push(format!("{id}\n  expected {expected}\n  actual   {actual}"));
        }
    }

    assert!(!cases.is_empty());
    assert!(mismatches.is_empty(), "{}", mismatches.join("\n"));
}
