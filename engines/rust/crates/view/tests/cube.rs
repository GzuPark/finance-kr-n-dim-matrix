mod support;

use matrix_query::Matrix;
use matrix_view::{CELL, CubeQuery, CubeView, Look, Tone, cube};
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
        view: &CubeView::Full,
        selection: None,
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
    let cells: Vec<(&str, Option<&str>, &str)> = model
        .cells()
        .iter()
        .map(|cell| (cell.account(), cell.product(), cell.metric()))
        .collect();

    let mut expected = Vec::new();
    for account in ["general", "pension"] {
        for product in ["stock", "bond", "fund"] {
            for metric in ["tax", "fee"] {
                expected.push((account, Some(product), metric));
            }
        }
    }
    assert_eq!(cells, expected);
}

/// Where the cell of `account`, `product`, `metric` sits.
fn at(account: &str, product: &str, metric: &str) -> Result<[i32; 3], String> {
    let model = cube(&matrix()?, &query()).map_err(|error| error.to_string())?;
    model
        .cells()
        .iter()
        .find(|cell| {
            cell.account() == account && cell.product() == Some(product) && cell.metric() == metric
        })
        .map(|cell| cell.at())
        .ok_or_else(|| "no cell".to_owned())
}

#[test]
fn neighbouring_cells_are_one_cell_apart() {
    let general = at("general", "stock", "tax").unwrap();
    let pension = at("pension", "stock", "tax").unwrap();
    let bond = at("general", "bond", "tax").unwrap();
    let fee = at("general", "stock", "fee").unwrap();

    assert_eq!(pension[0] - general[0], CELL);
    assert_eq!(general[1] - bond[1], CELL);
    assert_eq!(fee[2] - general[2], CELL);
}

#[test]
fn accounts_run_across_in_twentieths_of_a_cell_from_the_centre() {
    assert_eq!(at("general", "stock", "tax").unwrap()[0], -10);
    assert_eq!(at("pension", "stock", "tax").unwrap()[0], 10);
}

#[test]
fn products_run_down_in_twentieths_of_a_cell_from_the_centre() {
    assert_eq!(at("general", "stock", "tax").unwrap()[1], 20);
    assert_eq!(at("general", "bond", "tax").unwrap()[1], 0);
    assert_eq!(at("general", "fund", "tax").unwrap()[1], -20);
}

#[test]
fn metrics_run_forward_in_twentieths_of_a_cell_from_the_centre() {
    assert_eq!(at("general", "stock", "tax").unwrap()[2], -10);
    assert_eq!(at("general", "stock", "fee").unwrap()[2], 10);
}

/// The look of `general`, `stock`, `metric` in a cube of `rules`.
fn look_of(metric: &str, rules: &[Value]) -> Result<Look, String> {
    let matrix = support::matrix(rules)?;
    let model = cube(&matrix, &query()).map_err(|error| error.to_string())?;
    model
        .cells()
        .iter()
        .find(|cell| {
            cell.account() == "general"
                && cell.product() == Some("stock")
                && cell.metric() == metric
        })
        .map(|cell| cell.look())
        .ok_or_else(|| format!("no cell of {metric}"))
}

fn state(state: &str) -> Value {
    json!({ "state": state })
}

fn value(value: Value) -> Value {
    json!({ "state": "value", "value": value })
}

/// The look of `general`, `stock`, `tax` with one rule of `fields`.
fn tax_look(fields: Value) -> Result<Look, String> {
    look_of("tax", &[on("tax_a001", "general", "stock", "tax", fields)])
}

#[test]
fn a_number_a_requirement_or_a_limit_state_is_a_value_block() {
    let values = [
        rate("0.1"),
        value(json!({ "type": "amount", "amount": 10_000, "currency": "KRW" })),
        value(json!({ "type": "duration", "years": 3 })),
        value(json!({ "type": "text", "text": "요건" })),
        state("unlimited"),
        state("no_enrollment_requirement"),
    ];

    for fields in values {
        assert_eq!(
            tax_look(fields.clone()).unwrap(),
            Look::Block(Tone::Value),
            "{fields}"
        );
    }
}

#[test]
fn an_exempt_cell_is_a_block_of_the_exempt_tone() {
    assert_eq!(
        tax_look(state("exempt")).unwrap(),
        Look::Block(Tone::Exempt)
    );
}

#[test]
fn a_deferred_cell_is_a_block_of_the_deferred_tone() {
    assert_eq!(
        tax_look(state("deferred")).unwrap(),
        Look::Block(Tone::Deferred)
    );
}

#[test]
fn a_not_applicable_cell_is_empty() {
    assert_eq!(tax_look(state("not_applicable")).unwrap(), Look::Empty);
}

#[test]
fn a_blank_cell_is_empty() {
    assert_eq!(tax_look(state("unknown")).unwrap(), Look::Empty);
    let elsewhere = [on("tax_a001", "pension", "stock", "tax", rate("0.1"))];
    assert_eq!(look_of("tax", &elsewhere).unwrap(), Look::Empty);
}

#[test]
fn an_ineligible_cell_is_empty() {
    let rules = [
        on("tax_a001", "general", "stock", "tax", rate("0.1")),
        on(
            "eligibility_a001",
            "general",
            "stock",
            "eligibility",
            state("ineligible"),
        ),
    ];

    assert_eq!(look_of("tax", &rules).unwrap(), Look::Empty);
}

#[test]
fn an_allowed_cell_is_a_block_of_the_allowed_tone() {
    let rules = [on(
        "eligibility_a001",
        "general",
        "stock",
        "eligibility",
        state("allowed"),
    )];

    assert_eq!(
        look_of("eligibility", &rules).unwrap(),
        Look::Block(Tone::Allowed)
    );
}

/// The look of `general`, `stock`, `tax` with one proposed rule of `fields`,
/// pending rules included.
fn proposed_look(mut fields: Value) -> Result<Look, String> {
    if let Some(fields) = fields.as_object_mut() {
        fields.insert("legal_status".to_owned(), json!("proposed"));
    }
    let matrix = support::matrix(&[on("tax_a001", "general", "stock", "tax", fields)])?;
    let mut pending = query();
    pending.include_pending = true;
    let model = cube(&matrix, &pending).map_err(|error| error.to_string())?;
    model
        .cells()
        .iter()
        .find(|cell| {
            cell.account() == "general" && cell.product() == Some("stock") && cell.metric() == "tax"
        })
        .map(|cell| cell.look())
        .ok_or_else(|| "no cell".to_owned())
}

#[test]
fn a_block_of_proposed_rules_only_has_the_pending_tone() {
    assert_eq!(
        proposed_look(rate("0.1")).unwrap(),
        Look::Block(Tone::Pending)
    );
    assert_eq!(
        proposed_look(state("exempt")).unwrap(),
        Look::Block(Tone::Pending)
    );
}

#[test]
fn an_empty_cell_of_proposed_rules_only_stays_empty() {
    assert_eq!(proposed_look(state("not_applicable")).unwrap(), Look::Empty);
}
