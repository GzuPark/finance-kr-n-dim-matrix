mod support;

use matrix_query::{GridSlice, Matrix};
use matrix_view::{Axis, SliceError, SliceQuery, slice};
use serde_json::{Value, json};
use support::rule;

/// `general` and `pension` with a `tax` of `stock` and `bond`, a `limit` of
/// `general` only, and no rule for `fee` or `eligibility`.
fn matrix() -> Result<Matrix, String> {
    let rate = |rate: &str| json!({ "state": "value", "value": { "type": "rate", "rate": rate, "base": "dividend" } });
    let on = |id: &str, account: &str, product: &str, mut fields: Value| {
        if let Some(fields) = fields.as_object_mut() {
            fields.insert("accounts".to_owned(), json!([account]));
            fields.insert("products".to_owned(), json!([product]));
        }
        rule(id, fields)
    };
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
        on("tax_a001", "general", "stock", rate("0.1")),
        on("tax_a002", "general", "bond", rate("0.2")),
        on("tax_a003", "pension", "stock", json!({ "state": "exempt" })),
        on(
            "tax_a004",
            "pension",
            "bond",
            json!({ "state": "deferred" }),
        ),
        limit,
    ])
}

const ACCOUNTS: [&str; 2] = ["general", "pension"];

fn query(slice: GridSlice<'_>) -> SliceQuery<'_> {
    SliceQuery {
        date: "2026-01-01",
        accounts: Some(&ACCOUNTS),
        slice,
        situation: None,
        include_pending: false,
    }
}

#[test]
fn a_product_slice_has_a_row_per_ruled_metric_and_a_column_per_account() {
    let shown = slice(&matrix().unwrap(), &query(GridSlice::Product("stock"))).unwrap();

    assert_eq!(
        serde_json::to_value(shown).unwrap(),
        json!({
            "axis": "product",
            "id": "stock",
            "combination": {
                "rowAxis": "metric",
                "columnAxis": "account",
                "rows": [{ "id": "tax", "name": "세금" }],
                "columns": [{ "id": "general", "name": "일반" }, { "id": "pension", "name": "연금" }],
                "cells": [[{ "kind": "rate", "text": "10%" }, { "kind": "exempt", "text": "비과세" }]]
            },
            "footnotes": []
        })
    );
}

#[test]
fn an_account_slice_has_its_products_by_metric_and_its_own_account_metrics() {
    let shown = slice(&matrix().unwrap(), &query(GridSlice::Account("general"))).unwrap();

    assert_eq!(
        serde_json::to_value(shown).unwrap(),
        json!({
            "axis": "account",
            "id": "general",
            "combination": {
                "rowAxis": "product",
                "columnAxis": "metric",
                "rows": [
                    { "id": "stock", "name": "주식" },
                    { "id": "bond", "name": "채권" },
                    { "id": "fund", "name": "펀드" }
                ],
                "columns": [{ "id": "tax", "name": "세금" }],
                "cells": [
                    [{ "kind": "rate", "text": "10%" }],
                    [{ "kind": "rate", "text": "20%" }],
                    [{ "kind": "blank", "text": "" }]
                ]
            },
            "account": {
                "rowAxis": "account",
                "columnAxis": "metric",
                "rows": [{ "id": "general", "name": "일반" }],
                "columns": [{ "id": "limit", "name": "한도" }],
                "cells": [[{ "kind": "amount", "text": "2,000만원" }]]
            },
            "footnotes": []
        })
    );
}

#[test]
fn a_metric_slice_has_a_row_per_product_and_a_column_per_account() {
    let shown = slice(&matrix().unwrap(), &query(GridSlice::Metric("tax"))).unwrap();

    assert_eq!(
        serde_json::to_value(shown).unwrap(),
        json!({
            "axis": "metric",
            "id": "tax",
            "combination": {
                "rowAxis": "product",
                "columnAxis": "account",
                "rows": [
                    { "id": "stock", "name": "주식" },
                    { "id": "bond", "name": "채권" },
                    { "id": "fund", "name": "펀드" }
                ],
                "columns": [{ "id": "general", "name": "일반" }, { "id": "pension", "name": "연금" }],
                "cells": [
                    [{ "kind": "rate", "text": "10%" }, { "kind": "exempt", "text": "비과세" }],
                    [{ "kind": "rate", "text": "20%" }, { "kind": "deferred", "text": "과세이연" }],
                    [{ "kind": "blank", "text": "" }, { "kind": "blank", "text": "" }]
                ]
            },
            "footnotes": []
        })
    );
}

#[test]
fn an_account_metric_slice_is_one_row_of_a_cell_per_account() {
    let shown = slice(&matrix().unwrap(), &query(GridSlice::Metric("limit"))).unwrap();

    assert_eq!(
        serde_json::to_value(shown).unwrap(),
        json!({
            "axis": "metric",
            "id": "limit",
            "account": {
                "rowAxis": "metric",
                "columnAxis": "account",
                "rows": [{ "id": "limit", "name": "한도" }],
                "columns": [{ "id": "general", "name": "일반" }, { "id": "pension", "name": "연금" }],
                "cells": [[{ "kind": "amount", "text": "2,000만원" }, { "kind": "blank", "text": "" }]]
            },
            "footnotes": []
        })
    );
}

#[test]
fn a_metric_without_a_rule_has_no_slice() {
    let error = slice(&matrix().unwrap(), &query(GridSlice::Metric("fee"))).unwrap_err();

    assert!(matches!(
        &error,
        SliceError::NotInCube { axis: Axis::Metric, id } if id == "fee"
    ));
    assert_eq!(error.to_string(), "metric \"fee\" is not in the cube");
}

#[test]
fn an_account_not_put_in_has_no_slice() {
    let accounts = ["general"];
    let mut asked = query(GridSlice::Account("pension"));
    asked.accounts = Some(&accounts);

    let error = slice(&matrix().unwrap(), &asked).unwrap_err();

    assert!(matches!(
        &error,
        SliceError::NotInCube { axis: Axis::Account, id } if id == "pension"
    ));
}

#[test]
fn an_id_the_taxonomy_lacks_is_not_in_the_cube() {
    let error = slice(&matrix().unwrap(), &query(GridSlice::Product("gold"))).unwrap_err();

    assert!(matches!(
        &error,
        SliceError::NotInCube { axis: Axis::Product, id } if id == "gold"
    ));
}

#[test]
fn an_account_slice_keeps_the_metrics_another_account_put_in_has_rules_for() {
    let shown = slice(&matrix().unwrap(), &query(GridSlice::Account("pension"))).unwrap();

    assert_eq!(
        serde_json::to_value(shown.account()).unwrap(),
        json!({
            "rowAxis": "account",
            "columnAxis": "metric",
            "rows": [{ "id": "pension", "name": "연금" }],
            "columns": [{ "id": "limit", "name": "한도" }],
            "cells": [[{ "kind": "blank", "text": "" }]]
        })
    );
}

#[test]
fn a_query_error_is_the_source_of_a_slice_error() {
    let error = slice(
        &matrix().unwrap(),
        &SliceQuery {
            date: "2026-02-30",
            ..query(GridSlice::Product("stock"))
        },
    )
    .unwrap_err();

    assert_eq!(
        std::error::Error::source(&error).map(ToString::to_string),
        Some("date \"2026-02-30\" is not a calendar day in YYYY-MM-DD".to_owned())
    );
}

#[test]
fn a_slice_not_in_the_cube_has_no_source() {
    let error = slice(&matrix().unwrap(), &query(GridSlice::Metric("fee"))).unwrap_err();

    assert!(std::error::Error::source(&error).is_none());
}
