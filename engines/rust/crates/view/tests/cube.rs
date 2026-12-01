mod support;

use matrix_query::Matrix;
use matrix_view::{CubeQuery, cube};
use serde_json::{Value, json};
use support::rule;

fn on(id: &str, account: &str, product: &str, metric: &str, mut fields: Value) -> Value {
    if let Some(fields) = fields.as_object_mut() {
        fields.insert("accounts".to_owned(), json!([account]));
        fields.insert("products".to_owned(), json!([product]));
        fields.insert("metric".to_owned(), json!(metric));
    }
    rule(id, fields)
}

fn rate(rate: &str) -> Value {
    json!({ "state": "value", "value": { "type": "rate", "rate": rate, "base": "dividend" } })
}

/// `tax` and `fee` have rules; `eligibility` has none; `limit`, asked per
/// account, has one.
fn matrix() -> Result<Matrix, String> {
    let mut limit = rule(
        "limit_a001",
        json!({
            "metric": "limit",
            "state": "value",
            "value": { "type": "amount", "amount": 20_000_000, "currency": "KRW" }
        }),
    );
    if let Some(limit) = limit.as_object_mut() {
        limit.remove("products");
    }
    support::matrix(&[
        on("tax_a001", "general", "stock", "tax", rate("0.1")),
        on("fee_a001", "pension", "bond", "fee", rate("0.01")),
        limit,
    ])
}

const ACCOUNTS: [&str; 2] = ["general", "pension"];

fn query() -> CubeQuery<'static> {
    CubeQuery {
        date: "2026-01-01",
        accounts: Some(&ACCOUNTS),
        include_pending: false,
    }
}

#[test]
fn the_cube_lists_the_accounts_put_in() {
    let model = cube(&matrix().unwrap(), &query()).unwrap();

    assert_eq!(model.accounts(), ["general", "pension"]);
}

#[test]
fn every_account_product_and_ruled_metric_has_one_cell_and_account_metrics_have_none() {
    let model = cube(&matrix().unwrap(), &query()).unwrap();
    let cells: Vec<(&str, &str, &str)> = model
        .cells()
        .iter()
        .map(|cell| (cell.account(), cell.product(), cell.metric()))
        .collect();

    let mut expected = Vec::new();
    for account in ["general", "pension"] {
        for product in ["stock", "bond", "fund"] {
            for metric in ["tax", "fee"] {
                expected.push((account, product, metric));
            }
        }
    }
    assert_eq!(cells, expected);
}

#[test]
fn a_cell_sits_in_half_cells_from_the_centre_accounts_across_products_down_metrics_forward() {
    let model = cube(&matrix().unwrap(), &query()).unwrap();
    let at = |account: &str, product: &str, metric: &str| {
        model
            .cells()
            .iter()
            .find(|cell| {
                cell.account() == account && cell.product() == product && cell.metric() == metric
            })
            .map(|cell| cell.at())
    };

    assert_eq!(at("general", "stock", "tax"), Some([-1, 2, -1]));
    assert_eq!(at("pension", "bond", "fee"), Some([1, 0, 1]));
    assert_eq!(at("pension", "fund", "tax"), Some([1, -2, -1]));
}
