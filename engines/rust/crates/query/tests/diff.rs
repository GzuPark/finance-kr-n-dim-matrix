mod support;

use matrix_query::{DiffQuery, Matrix};
use serde_json::{Value, json};

fn matrix(rules: &[Value]) -> Result<Matrix, String> {
    let files = support::files("tests/contract/data")?;
    let text = support::rules_file(rules);
    let mut input = files.input();
    input.rules = vec![("rules.json", &text)];
    Matrix::new(&input).map_err(|error| error.to_string())
}

fn changes(matrix: &Matrix) -> Result<Value, String> {
    let result = matrix
        .diff(&DiffQuery {
            from: "2025-01-01",
            to: "2026-01-01",
            account: "general",
            product: None,
            metric: "sample_limit",
            include_pending: false,
            include_unverified: false,
        })
        .map_err(|error| error.to_string())?;
    let result = serde_json::to_value(result).map_err(|error| error.to_string())?;
    result
        .get("changes")
        .cloned()
        .ok_or_else(|| "no changes".to_owned())
}

#[test]
fn an_amount_or_a_duration_is_compared_as_a_number() {
    for (before, after) in [
        (
            json!({"type": "amount", "amount": 1000, "currency": "KRW"}),
            json!({"type": "amount", "amount": 1000.0, "currency": "KRW"}),
        ),
        (
            json!({"type": "duration", "years": 3}),
            json!({"type": "duration", "years": 3.0}),
        ),
    ] {
        let matrix = matrix(&[
            support::rule(
                "before",
                json!({"state": "value", "value": before, "effective_to": "2026-01-01"}),
            ),
            support::rule(
                "after",
                json!({"state": "value", "value": after, "effective_from": "2026-01-01"}),
            ),
        ])
        .unwrap();

        assert_eq!(changes(&matrix).unwrap(), json!([]), "{before} {after}");
    }
}
