mod support;

use matrix_query::{CellQuery, DiffQuery, Matrix};
use serde_json::Value;

fn text<'a>(query: &'a Value, key: &str) -> Option<&'a str> {
    query.get(key).and_then(Value::as_str)
}

fn flag(query: &Value, key: &str) -> bool {
    query.get(key).and_then(Value::as_bool).unwrap_or(false)
}

#[test]
fn every_cell_case_matches_its_expected_result() {
    let files = support::files("tests/contract/data").unwrap();
    let matrix = Matrix::new(&files.input()).unwrap();
    let cases = support::contract_cases("cell").unwrap();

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
        let actual = serde_json::to_value(matrix.cell(&cell).unwrap()).unwrap();
        let expected = case.get("expected").unwrap();
        if &actual != expected {
            mismatches.push(format!("{id}\n  expected {expected}\n  actual   {actual}"));
        }
    }

    assert!(!cases.is_empty());
    assert!(mismatches.is_empty(), "{}", mismatches.join("\n"));
}

#[test]
fn every_diff_case_matches_its_expected_result() {
    let files = support::files("tests/contract/data").unwrap();
    let matrix = Matrix::new(&files.input()).unwrap();
    let cases = support::contract_cases("diff").unwrap();

    let mut mismatches = Vec::new();
    for case in &cases {
        let id = text(case, "id").unwrap();
        let query = case.get("query").unwrap();
        let diff = DiffQuery {
            from: text(query, "from").unwrap(),
            to: text(query, "to").unwrap(),
            account: text(query, "account").unwrap(),
            product: text(query, "product"),
            metric: text(query, "metric").unwrap(),
            include_pending: flag(query, "include_pending"),
            include_unverified: flag(query, "include_unverified"),
        };
        let expected = case.get("expected").unwrap();
        let actual = match matrix.diff(&diff) {
            Ok(result) => serde_json::to_value(result).unwrap(),
            Err(error) => {
                mismatches.push(format!("{id}\n  expected {expected}\n  error    {error}"));
                continue;
            }
        };
        if &actual != expected {
            mismatches.push(format!("{id}\n  expected {expected}\n  actual   {actual}"));
        }
    }

    assert!(!cases.is_empty());
    assert!(mismatches.is_empty(), "{}", mismatches.join("\n"));
}
