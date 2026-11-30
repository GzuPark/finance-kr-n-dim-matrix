mod support;

use matrix_query::{CellQuery, CellResult, Matrix};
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
    let result = matrix.cell(query).map_err(|error| format!("{error:?}"))?;
    serde_json::to_value(result).map_err(|error| error.to_string())
}

#[test]
fn rules_of_the_account_product_and_metric_answer_the_cell() {
    let matrix = matrix(&[
        support::rule(
            "match",
            json!({
                "metric": "sell_transaction_tax",
                "products": ["kr_stock_kospi"],
                "component": "securities_transaction_tax",
                "conditions": ["증권시장에서 거래"],
                "state": "value",
                "value": {"type": "rate", "rate": "0.1", "base": "sale_proceeds"}
            }),
        ),
        support::rule(
            "other_account",
            json!({"accounts": ["isa"], "metric": "sell_transaction_tax", "products": ["kr_stock_kospi"]}),
        ),
        support::rule("other_product", json!({"metric": "sell_transaction_tax", "products": ["kr_stock_kosdaq"]})),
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
        answer(&matrix, &query("general", None, "sample_limit")).unwrap(),
        json!({"status": "resolved", "entries": [{"rule_id": "account_level", "state": "exempt"}]})
    );
}

#[test]
fn a_rule_applies_from_its_start_date_up_to_but_not_on_its_end_date() {
    let matrix = matrix(&[
        support::rule("starts_today", json!({"effective_from": "2026-01-01"})),
        support::rule("ends_today", json!({"effective_to": "2026-01-01"})),
        support::rule("starts_tomorrow", json!({"effective_from": "2026-01-02"})),
        support::rule("open_ended", json!({"effective_to": null})),
    ])
    .unwrap();

    assert_eq!(
        answer(&matrix, &query("general", None, "sample_limit")).unwrap(),
        json!({
            "status": "resolved",
            "entries": [
                {"rule_id": "open_ended", "state": "unknown"},
                {"rule_id": "starts_today", "state": "unknown"}
            ]
        })
    );
}

#[test]
fn proposed_and_passed_rules_count_only_when_pending_rules_are_included() {
    let matrix = matrix(&[
        support::rule("a_enacted", json!({"legal_status": "enacted"})),
        support::rule("b_notice", json!({"legal_status": "notice"})),
        support::rule("c_proposed", json!({"legal_status": "proposed"})),
        support::rule("d_passed", json!({"legal_status": "passed"})),
    ])
    .unwrap();
    let ids = |include_pending: bool| -> Vec<String> {
        let mut cell = query("general", None, "sample_limit");
        cell.include_pending = include_pending;
        rule_ids(&answer(&matrix, &cell).unwrap())
    };

    assert_eq!(ids(false), ["a_enacted", "b_notice"]);
    assert_eq!(
        ids(true),
        ["a_enacted", "b_notice", "c_proposed", "d_passed"]
    );
}

#[test]
fn unverified_rules_count_only_when_unverified_rules_are_included() {
    let matrix = matrix(&[
        support::rule("a_verified", json!({"review_status": "verified"})),
        support::rule("b_checked", json!({"review_status": "source_checked"})),
        support::rule("c_conflict", json!({"review_status": "conflict"})),
        support::rule("d_unverified", json!({"review_status": "unverified"})),
    ])
    .unwrap();
    let ids = |include_unverified: bool| -> Vec<String> {
        let mut cell = query("general", None, "sample_limit");
        cell.include_unverified = include_unverified;
        rule_ids(&answer(&matrix, &cell).unwrap())
    };

    assert_eq!(ids(false), ["a_verified", "b_checked", "c_conflict"]);
    assert_eq!(
        ids(true),
        ["a_verified", "b_checked", "c_conflict", "d_unverified"]
    );
}

fn eligibility(id: &str, state: &str) -> Value {
    support::rule(
        id,
        json!({"metric": "eligibility", "products": ["kr_stock_kospi"], "state": state}),
    )
}

#[test]
fn an_ineligible_product_answers_every_other_metric_with_its_eligibility_rule() {
    let matrix = matrix(&[
        eligibility("b_no", "ineligible"),
        eligibility("a_no", "ineligible"),
        support::rule(
            "tax",
            json!({"metric": "sell_transaction_tax", "products": ["kr_stock_kospi"]}),
        ),
    ])
    .unwrap();

    assert_eq!(
        answer(
            &matrix,
            &query("general", Some("kr_stock_kospi"), "sell_transaction_tax")
        )
        .unwrap(),
        json!({"status": "ineligible", "entries": [], "eligibility_rule": "a_no"})
    );
}

#[test]
fn a_pending_ineligible_rule_makes_the_cell_ineligible_only_when_pending_rules_are_included() {
    let mut proposed = eligibility("proposed_no", "ineligible");
    if let Some(fields) = proposed.as_object_mut() {
        fields.insert("legal_status".to_owned(), json!("proposed"));
    }
    let matrix = matrix(&[
        eligibility("current_yes", "allowed"),
        proposed,
        support::rule(
            "tax",
            json!({"metric": "sell_transaction_tax", "products": ["kr_stock_kospi"]}),
        ),
    ])
    .unwrap();
    let ask = |include_pending: bool| {
        let mut cell = query("general", Some("kr_stock_kospi"), "sell_transaction_tax");
        cell.include_pending = include_pending;
        answer(&matrix, &cell).unwrap()
    };

    assert_eq!(
        ask(true),
        json!({"status": "ineligible", "entries": [], "eligibility_rule": "proposed_no"})
    );
    assert_eq!(rule_ids(&ask(false)), ["tax"]);
}

#[test]
fn eligibility_is_skipped_for_eligibility_itself_for_allowed_and_without_a_product() {
    let matrix = matrix(&[
        eligibility("no", "ineligible"),
        support::rule(
            "tax",
            json!({"metric": "sell_transaction_tax", "products": ["kr_stock_kospi"]}),
        ),
        support::rule("account_tax", json!({})),
    ])
    .unwrap();
    let allowed = self::matrix(&[
        eligibility("yes", "allowed"),
        support::rule(
            "tax",
            json!({"metric": "sell_transaction_tax", "products": ["kr_stock_kospi"]}),
        ),
    ])
    .unwrap();

    let kospi = |metric| query("general", Some("kr_stock_kospi"), metric);
    assert_eq!(
        rule_ids(&answer(&matrix, &kospi("eligibility")).unwrap()),
        ["no"]
    );
    assert_eq!(
        rule_ids(&answer(&allowed, &kospi("sell_transaction_tax")).unwrap()),
        ["tax"]
    );
    assert_eq!(
        rule_ids(&answer(&matrix, &query("general", None, "sample_limit")).unwrap()),
        ["account_tax"]
    );
}

#[test]
fn entries_list_by_component_order_then_current_before_pending_then_rule_id() {
    let matrix = matrix(&[
        support::rule("a_rural", json!({"component": "rural_special_tax"})),
        support::rule(
            "z_securities",
            json!({"component": "securities_transaction_tax"}),
        ),
        support::rule("m_none", json!({})),
        support::rule("b_pending_none", json!({"legal_status": "proposed"})),
        support::rule("c_none", json!({})),
    ])
    .unwrap();
    let mut cell = query("general", None, "sample_limit");
    cell.include_pending = true;

    assert_eq!(
        rule_ids(&answer(&matrix, &cell).unwrap()),
        [
            "c_none",
            "m_none",
            "b_pending_none",
            "z_securities",
            "a_rural"
        ]
    );
}

#[test]
fn the_eligibility_rule_is_the_first_ineligible_rule_in_listing_order() {
    let mut pending = eligibility("a_pending_no", "ineligible");
    if let Some(fields) = pending.as_object_mut() {
        fields.insert("legal_status".to_owned(), json!("proposed"));
    }
    let matrix = matrix(&[pending, eligibility("b_no", "ineligible")]).unwrap();
    let mut cell = query("general", Some("kr_stock_kospi"), "sell_transaction_tax");
    cell.include_pending = true;

    assert_eq!(
        answer(&matrix, &cell).unwrap().get("eligibility_rule"),
        Some(&json!("b_no"))
    );
}

fn rule_ids(answer: &Value) -> Vec<String> {
    answer
        .get("entries")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|entry| entry.get("rule_id").and_then(Value::as_str))
        .map(str::to_owned)
        .collect()
}

#[test]
fn an_entry_can_be_read_without_serializing_it() {
    let matrix = matrix(&[support::rule(
        "match",
        json!({
            "component": "securities_transaction_tax",
            "conditions": ["증권시장에서 거래"],
            "state": "value",
            "value": {"type": "rate", "rate": "0.1", "base": "sale_proceeds"}
        }),
    )])
    .unwrap();

    let result = matrix
        .cell(&query("general", None, "sample_limit"))
        .unwrap();
    let entries = match &result {
        CellResult::Resolved { entries } => entries.as_slice(),
        _ => &[],
    };
    assert_eq!(entries.len(), 1);
    let entry = &entries[0];
    assert_eq!(entry.rule_id(), "match");
    assert_eq!(entry.component(), Some("securities_transaction_tax"));
    assert_eq!(
        entry.conditions(),
        Some(["증권시장에서 거래".to_owned()].as_slice())
    );
    assert_eq!(entry.state(), "value");
    assert_eq!(
        entry.value(),
        Some(&json!({"type": "rate", "rate": "0.1", "base": "sale_proceeds"}))
    );
}

#[test]
fn a_cell_without_rules_is_unknown() {
    let matrix = matrix(&[support::rule("elsewhere", json!({"accounts": ["isa"]}))]).unwrap();

    assert_eq!(
        answer(&matrix, &query("general", None, "sample_limit")).unwrap(),
        json!({"status": "unknown", "entries": []})
    );
}
