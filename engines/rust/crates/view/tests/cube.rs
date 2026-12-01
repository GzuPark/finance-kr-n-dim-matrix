mod support;

use matrix_query::Matrix;
use matrix_view::{CubeQuery, Look, Tone, cube};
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

/// The look of `general`, `stock`, `metric` in a cube of `rules`.
fn look_of(metric: &str, rules: &[Value]) -> Result<Look, String> {
    let matrix = support::matrix(rules)?;
    let model = cube(&matrix, &query()).map_err(|error| error.to_string())?;
    model
        .cells()
        .iter()
        .find(|cell| {
            cell.account() == "general" && cell.product() == "stock" && cell.metric() == metric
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

#[test]
fn every_kind_of_value_has_its_shape_and_tone() {
    let tax = |fields: Value| vec![on("tax_a001", "general", "stock", "tax", fields)];
    let cases = [
        ("rate", tax(rate("0.1")), Look::Block(Tone::Value)),
        (
            "amount",
            tax(value(
                json!({ "type": "amount", "amount": 10_000, "currency": "KRW" }),
            )),
            Look::Block(Tone::Value),
        ),
        (
            "duration",
            tax(value(json!({ "type": "duration", "years": 3 }))),
            Look::Block(Tone::Value),
        ),
        (
            "requirement",
            tax(value(json!({ "type": "text", "text": "요건" }))),
            Look::Block(Tone::Value),
        ),
        (
            "unlimited",
            tax(state("unlimited")),
            Look::Block(Tone::Value),
        ),
        (
            "no_enrollment_requirement",
            tax(state("no_enrollment_requirement")),
            Look::Block(Tone::Value),
        ),
        ("exempt", tax(state("exempt")), Look::Block(Tone::Exempt)),
        (
            "deferred",
            tax(state("deferred")),
            Look::Block(Tone::Deferred),
        ),
        ("not_applicable", tax(state("not_applicable")), Look::Empty),
        ("unknown", tax(state("unknown")), Look::Empty),
        (
            "blank",
            vec![on("tax_a001", "pension", "stock", "tax", rate("0.1"))],
            Look::Empty,
        ),
        (
            "ineligible",
            vec![
                on("tax_a001", "general", "stock", "tax", rate("0.1")),
                on(
                    "eligibility_a001",
                    "general",
                    "stock",
                    "eligibility",
                    state("ineligible"),
                ),
            ],
            Look::Empty,
        ),
    ];

    for (kind, rules, expected) in cases {
        assert_eq!(look_of("tax", &rules).unwrap(), expected, "{kind}");
    }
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
            cell.account() == "general" && cell.product() == "stock" && cell.metric() == "tax"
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
