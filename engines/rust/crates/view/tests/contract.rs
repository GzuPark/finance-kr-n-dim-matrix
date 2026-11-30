mod support;

use matrix_query::{CellQuery, Matrix};
use matrix_view::{Situation, TableCell, TableQuery, cell_value, table};
use serde_json::Value;

fn text<'a>(query: &'a Value, key: &str) -> Option<&'a str> {
    query.get(key).and_then(Value::as_str)
}

fn flag(query: &Value, key: &str) -> bool {
    query.get(key).and_then(Value::as_bool).unwrap_or(false)
}

#[test]
fn every_display_case_matches_its_expected_result() {
    let files = support::contract_files().unwrap();
    let matrix = Matrix::new(&files.input()).unwrap();
    let cases = support::contract_cases("display").unwrap();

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

#[test]
fn every_display_table_case_matches_its_expected_result() {
    let files = support::contract_files().unwrap();
    let matrix = Matrix::new(&files.input()).unwrap();
    let cases = support::contract_cases("display_table").unwrap();

    let mut mismatches = Vec::new();
    for case in &cases {
        let id = text(case, "id").unwrap();
        let query = case.get("query").unwrap();
        let cells: Vec<TableCell<'_>> = query
            .get("cells")
            .and_then(Value::as_array)
            .unwrap()
            .iter()
            .map(|cell| TableCell {
                account: text(cell, "account").unwrap(),
                product: text(cell, "product"),
                metric: text(cell, "metric").unwrap(),
            })
            .collect();
        let numbered = table(
            &matrix,
            &TableQuery {
                date: text(query, "date").unwrap(),
                situation: text(query, "situation").map(|id| Situation::parse(id).unwrap()),
                include_pending: flag(query, "include_pending"),
                include_unverified: flag(query, "include_unverified"),
                cells: &cells,
            },
        )
        .unwrap();
        let actual = serde_json::to_value(numbered).unwrap();
        let expected = case.get("expected").unwrap();
        if &actual != expected {
            mismatches.push(format!("{id}\n  expected {expected}\n  actual   {actual}"));
        }
    }

    assert!(!cases.is_empty());
    assert!(mismatches.is_empty(), "{}", mismatches.join("\n"));
}
