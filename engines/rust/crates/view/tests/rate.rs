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
