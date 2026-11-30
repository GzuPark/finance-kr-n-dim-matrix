mod support;

use serde_json::{Value, json};
use support::{rule, shown};

fn rate(rate: &str, base: &str, component: Option<&str>, conditions: &[&str]) -> Value {
    let mut fields = json!({
        "state": "value",
        "value": { "type": "rate", "rate": rate, "base": base }
    });
    if let Some(fields) = fields.as_object_mut() {
        if let Some(component) = component {
            fields.insert("component".to_owned(), json!(component));
        }
        if !conditions.is_empty() {
            fields.insert("conditions".to_owned(), json!(conditions));
        }
    }
    fields
}

/// The `tax` cell with one rule per entry, IDs in the order given.
fn cell(entries: Vec<Value>) -> Result<Value, String> {
    let rules: Vec<Value> = entries
        .into_iter()
        .enumerate()
        .map(|(index, fields)| rule(&format!("tax_a{index:03}"), fields))
        .collect();
    shown(&rules, None)
}

#[test]
fn a_cell_of_a_stacked_rate_only_shows_it_and_footnotes_it() {
    let entries = vec![rate(
        "0.1",
        "withheld_income_tax",
        Some("local_income_tax"),
        &[],
    )];

    assert_eq!(
        cell(entries).unwrap(),
        json!({
            "kind": "rate",
            "text": "10%",
            "footnotes": ["지방소득세 원천징수하는 소득세의 10%"]
        })
    );
}

#[test]
fn the_first_of_rates_not_on_an_amount_is_shown_and_all_are_footnoted() {
    let entries = vec![
        rate("0.2", "retirement_income_tax", None, &[]),
        rate("0.1", "withheld_income_tax", Some("local_income_tax"), &[]),
    ];

    assert_eq!(
        cell(entries).unwrap(),
        json!({
            "kind": "rate",
            "text": "20%",
            "footnotes": ["이연된 퇴직소득세의 20%", "지방소득세 원천징수하는 소득세의 10%"]
        })
    );
}

#[test]
fn a_foreign_only_rate_on_an_amount_is_shown_and_footnoted() {
    let entries = vec![
        rate("0.0185", "dividend", Some("foreign_withholding_tax"), &[]),
        rate("0.38", "foreign_tax_paid", Some("foreign_tax_credit"), &[]),
    ];

    assert_eq!(
        cell(entries).unwrap(),
        json!({
            "kind": "rate",
            "text": "1.85%",
            "footnotes": [
                "외국 원천징수세 배당금의 1.85%",
                "외국납부세액 차감 외국에 낸 세액의 38%"
            ]
        })
    );
}

#[test]
fn a_rate_on_an_amount_is_shown_without_footnotes() {
    let entries = vec![rate("0.154", "dividend", None, &[])];

    assert_eq!(
        cell(entries).unwrap(),
        json!({ "kind": "rate", "text": "15.4%" })
    );
}

#[test]
fn rates_of_different_components_are_added() {
    let entries = vec![
        rate("0.14", "dividend", Some("income_tax"), &[]),
        rate("0.014", "dividend", Some("local_income_tax"), &[]),
    ];

    assert_eq!(
        cell(entries).unwrap(),
        json!({ "kind": "rate", "text": "15.4%" })
    );
}

#[test]
fn rates_of_one_component_make_a_range_from_the_smallest_to_the_largest() {
    let entries = vec![
        rate("0.45", "capital_gain", Some("income_tax"), &["조건 다"]),
        rate("0.06", "capital_gain", Some("income_tax"), &["조건 가"]),
        rate("0.24", "capital_gain", Some("income_tax"), &["조건 나"]),
        rate(
            "0.006",
            "capital_gain",
            Some("local_income_tax"),
            &["조건 가"],
        ),
        rate(
            "0.045",
            "capital_gain",
            Some("local_income_tax"),
            &["조건 다"],
        ),
    ];

    assert_eq!(
        cell(entries).unwrap(),
        json!({ "kind": "rate", "text": "6.6~49.5%" })
    );
}

#[test]
fn a_rate_on_another_amount_base_than_the_first_is_footnoted() {
    let entries = vec![
        rate("0.0023", "sale_proceeds", None, &[]),
        rate("0.15", "trade_amount", Some("income_tax"), &[]),
    ];

    assert_eq!(
        cell(entries).unwrap(),
        json!({
            "kind": "rate",
            "text": "0.23%",
            "footnotes": ["소득세 거래대금의 15%"]
        })
    );
}

#[test]
fn every_live_entry_not_summed_is_footnoted_in_listing_order() {
    let entries = vec![
        rate("0.154", "dividend", None, &[]),
        json!({
            "component": "income_tax",
            "state": "value",
            "value": { "type": "amount", "amount": 2_000_000, "currency": "KRW" }
        }),
        rate(
            "0.2",
            "retirement_income_tax",
            Some("local_income_tax"),
            &[],
        ),
        rate("0.15", "dividend", Some("foreign_withholding_tax"), &[]),
    ];

    assert_eq!(
        cell(entries).unwrap(),
        json!({
            "kind": "rate",
            "text": "15.4%",
            "footnotes": [
                "소득세 200만원",
                "지방소득세 이연된 퇴직소득세의 20%",
                "외국 원천징수세 배당금의 15%"
            ]
        })
    );
}

#[test]
fn a_stacked_rate_multiplies_the_added_rates() {
    let entries = vec![
        rate("0.14", "dividend", Some("income_tax"), &[]),
        rate("0.1", "withheld_income_tax", Some("local_income_tax"), &[]),
    ];

    assert_eq!(
        cell(entries).unwrap(),
        json!({ "kind": "rate", "text": "15.4%" })
    );
}

#[test]
fn each_end_of_the_range_takes_its_own_end_of_the_stacked_rates() {
    let entries = vec![
        rate("0.06", "capital_gain", Some("income_tax"), &["조건 가"]),
        rate("0.45", "capital_gain", Some("income_tax"), &["조건 나"]),
        rate(
            "0.1",
            "withheld_income_tax",
            Some("local_income_tax"),
            &["조건 가"],
        ),
        rate(
            "0.2",
            "withheld_income_tax",
            Some("local_income_tax"),
            &["조건 나"],
        ),
    ];

    assert_eq!(
        cell(entries).unwrap(),
        json!({ "kind": "rate", "text": "6.6~54%" })
    );
}

#[test]
fn a_stacked_rate_on_another_base_than_the_first_is_footnoted() {
    let entries = vec![
        rate("0.14", "dividend", Some("income_tax"), &[]),
        rate("0.1", "withheld_income_tax", Some("local_income_tax"), &[]),
        rate("0.2", "income_tax_credit", Some("local_income_tax"), &[]),
    ];

    assert_eq!(
        cell(entries).unwrap(),
        json!({
            "kind": "rate",
            "text": "15.4%",
            "footnotes": ["지방소득세 공제되는 소득세액의 20%"]
        })
    );
}
