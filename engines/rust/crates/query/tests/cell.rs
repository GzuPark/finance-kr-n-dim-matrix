mod support;

use matrix_query::{CellQuery, Matrix};
use serde_json::{Value, json};

fn matrix(rules: &[Value]) -> Result<Matrix, String> {
    let files = support::files("tests/contract/data")?;
    let text = support::rules_file(rules);
    let mut input = files.input();
    input.rules = vec![("rules.json", &text)];
    Matrix::new(&input).map_err(|error| error.to_string())
}

fn query<'a>(account: &'a str, product: Option<&'a str>, metric: &'a str) -> CellQuery<'a> {
    CellQuery {
        date: "2026-01-01",
        account,
        product,
        metric,
        include_pending: false,
        include_unverified: false,
    }
}

fn answer(matrix: &Matrix, query: &CellQuery<'_>) -> Result<Value, String> {
    serde_json::to_value(matrix.cell(query)).map_err(|error| error.to_string())
}

#[test]
fn rules_of_the_account_product_and_metric_answer_the_cell() {
    let matrix = matrix(&[
        support::rule(
            "match",
            json!({
                "products": ["kr_stock_kospi"],
                "component": "securities_transaction_tax",
                "conditions": ["증권시장에서 거래"],
                "state": "value",
                "value": {"type": "rate", "rate": "0.1", "base": "sale_proceeds"}
            }),
        ),
        support::rule(
            "other_account",
            json!({"accounts": ["isa"], "products": ["kr_stock_kospi"]}),
        ),
        support::rule("other_product", json!({"products": ["kr_stock_kosdaq"]})),
        support::rule(
            "other_metric",
            json!({"metric": "eligibility", "products": ["kr_stock_kospi"]}),
        ),
        support::rule("account_level", json!({"state": "exempt"})),
    ])
    .unwrap();

    assert_eq!(
        answer(
            &matrix,
            &query("general", Some("kr_stock_kospi"), "sell_transaction_tax")
        )
        .unwrap(),
        json!({
            "status": "resolved",
            "entries": [{
                "rule_id": "match",
                "component": "securities_transaction_tax",
                "conditions": ["증권시장에서 거래"],
                "state": "value",
                "value": {"type": "rate", "rate": "0.1", "base": "sale_proceeds"}
            }]
        })
    );
    assert_eq!(
        answer(&matrix, &query("general", None, "sell_transaction_tax")).unwrap(),
        json!({"status": "resolved", "entries": [{"rule_id": "account_level", "state": "exempt"}]})
    );
}

#[test]
fn a_cell_without_rules_is_unknown() {
    let matrix = matrix(&[support::rule("elsewhere", json!({"accounts": ["isa"]}))]).unwrap();

    assert_eq!(
        answer(&matrix, &query("general", None, "sell_transaction_tax")).unwrap(),
        json!({"status": "unknown", "entries": []})
    );
}
