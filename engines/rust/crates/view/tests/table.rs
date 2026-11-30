mod support;

use matrix_query::{IdKind, QueryProblem};
use matrix_view::{TableCell, TableQuery, table};
use serde_json::{Value, json};
use support::rule;

fn on(product: &str, id: &str, mut fields: Value) -> Value {
    if let Some(fields) = fields.as_object_mut() {
        fields.insert("products".to_owned(), json!([product]));
    }
    rule(id, fields)
}

fn component_rate(rate: &str, base: &str, component: &str) -> Value {
    json!({
        "component": component,
        "state": "value",
        "value": { "type": "rate", "rate": rate, "base": base }
    })
}

fn query<'a>(cells: &'a [TableCell<'a>]) -> TableQuery<'a> {
    TableQuery {
        date: "2026-01-01",
        situation: None,
        include_pending: false,
        include_unverified: false,
        cells,
    }
}

fn cell(product: &str) -> TableCell<'_> {
    TableCell {
        account: "general",
        product: Some(product),
        metric: "tax",
    }
}

#[test]
fn footnotes_are_numbered_in_reading_order_and_a_shared_sentence_shares_its_number() {
    let matrix = support::matrix(&[
        on(
            "stock",
            "tax_a001",
            component_rate("0.1", "dividend", "income_tax"),
        ),
        on(
            "stock",
            "tax_a002",
            component_rate("0.02", "dividend", "foreign_withholding_tax"),
        ),
        on(
            "bond",
            "tax_b001",
            component_rate("0.1", "dividend", "income_tax"),
        ),
        on(
            "bond",
            "tax_b002",
            component_rate("0.02", "dividend", "foreign_withholding_tax"),
        ),
        on(
            "bond",
            "tax_b003",
            json!({ "state": "value", "value": { "type": "text", "text": "가상 요건" } }),
        ),
        on(
            "fund",
            "tax_c001",
            component_rate("0.1", "dividend", "income_tax"),
        ),
    ])
    .unwrap();
    let cells = [cell("bond"), cell("stock"), cell("fund")];

    let numbered = serde_json::to_value(table(&matrix, &query(&cells)).unwrap()).unwrap();

    assert_eq!(
        numbered,
        json!({
            "cells": [
                { "kind": "rate", "text": "10%", "marks": [1, 2] },
                { "kind": "rate", "text": "10%", "marks": [2] },
                { "kind": "rate", "text": "10%" }
            ],
            "footnotes": ["가상 요건", "외국 원천징수세 배당금의 2%"]
        })
    );
}

#[test]
fn a_table_without_cells_has_no_footnotes() {
    let matrix = support::matrix(&[]).unwrap();

    let numbered = serde_json::to_value(table(&matrix, &query(&[])).unwrap()).unwrap();

    assert_eq!(numbered, json!({ "cells": [], "footnotes": [] }));
}

#[test]
fn a_pending_cell_keeps_its_flag_beside_its_marks() {
    let mut proposed = component_rate("0.1", "dividend", "income_tax");
    proposed["legal_status"] = json!("proposed");
    let matrix = support::matrix(&[on("stock", "tax_a001", proposed)]).unwrap();
    let cells = [cell("stock")];
    let mut pending = query(&cells);
    pending.include_pending = true;

    let numbered = serde_json::to_value(table(&matrix, &pending).unwrap()).unwrap();

    assert_eq!(
        numbered,
        json!({
            "cells": [{ "kind": "rate", "text": "10%", "pending": true, "marks": [1] }],
            "footnotes": ["시행되지 않은 안"]
        })
    );
}

#[test]
fn the_first_invalid_cell_stops_the_table_with_only_its_problems() {
    let matrix = support::matrix(&[]).unwrap();
    let cells = [
        cell("stock"),
        cell("nope"),
        TableCell {
            account: "nobody",
            product: Some("stock"),
            metric: "tax",
        },
    ];

    let error = table(&matrix, &query(&cells)).unwrap_err();

    assert_eq!(
        error.problems(),
        [QueryProblem::UnknownId {
            kind: IdKind::Product,
            id: "nope".to_owned()
        }]
    );
}

#[test]
fn the_same_query_gives_an_equal_table() {
    let matrix = support::matrix(&[on(
        "stock",
        "tax_a001",
        component_rate("0.02", "dividend", "foreign_withholding_tax"),
    )])
    .unwrap();
    let cells = [cell("stock"), cell("bond")];
    let first = query(&cells);
    let again = first;

    assert_eq!(
        table(&matrix, &first).unwrap(),
        table(&matrix, &again).unwrap()
    );
}
