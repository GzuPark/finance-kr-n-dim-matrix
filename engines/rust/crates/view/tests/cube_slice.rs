mod support;

use matrix_query::Matrix;
use matrix_view::{Axis, CubeModel, CubeQuery, cube};
use serde_json::{Value, json};
use support::rule;

fn on(id: &str, account: &str, product: &str, metric: &str) -> Value {
    rule(
        id,
        json!({
            "accounts": [account],
            "products": [product],
            "metric": metric,
            "state": "value",
            "value": { "type": "rate", "rate": "0.1", "base": "dividend" }
        }),
    )
}

fn limit(account: &str) -> Value {
    let mut limit = rule(
        &format!("limit_{account}"),
        json!({
            "accounts": [account],
            "metric": "limit",
            "state": "value",
            "value": { "type": "amount", "amount": 20_000_000, "currency": "KRW" }
        }),
    );
    if let Some(limit) = limit.as_object_mut() {
        limit.remove("products");
    }
    limit
}

/// `tax` and `fee` have rules and `eligibility` has none; `limit`, asked
/// per account, has one for each account.
fn matrix() -> Result<Matrix, String> {
    support::matrix(&[
        on("tax_a001", "general", "stock", "tax"),
        on("fee_a001", "pension", "bond", "fee"),
        limit("general"),
        limit("pension"),
    ])
}

const BOTH: [&str; 2] = ["general", "pension"];

fn model(accounts: &[&str]) -> Result<CubeModel, String> {
    cube(
        &matrix()?,
        &CubeQuery {
            date: "2026-01-01",
            accounts: Some(accounts),
            include_pending: false,
        },
    )
    .map_err(|error| error.to_string())
}

#[test]
fn every_account_put_in_can_be_sliced() {
    assert_eq!(
        model(&BOTH).unwrap().sliceable().ids(Axis::Account),
        ["general", "pension"]
    );
}

#[test]
fn an_account_not_put_in_cannot_be_sliced() {
    assert_eq!(
        model(&["general"]).unwrap().sliceable().ids(Axis::Account),
        ["general"]
    );
}

#[test]
fn every_product_can_be_sliced() {
    assert_eq!(
        model(&BOTH).unwrap().sliceable().ids(Axis::Product),
        ["stock", "bond", "fund"]
    );
}

#[test]
fn the_cube_metrics_and_then_the_account_metrics_can_be_sliced_but_not_one_left_out() {
    assert_eq!(
        model(&BOTH).unwrap().sliceable().ids(Axis::Metric),
        ["tax", "fee", "limit"]
    );
}

#[test]
fn no_product_can_be_sliced_when_the_cube_has_no_metric() {
    let matrix = support::matrix(&[limit("general")]).unwrap();
    let model = cube(
        &matrix,
        &CubeQuery {
            date: "2026-01-01",
            accounts: Some(&BOTH),
            include_pending: false,
        },
    )
    .unwrap();

    assert!(model.sliceable().ids(Axis::Product).is_empty());
    assert_eq!(model.sliceable().ids(Axis::Metric), ["limit"]);
}
