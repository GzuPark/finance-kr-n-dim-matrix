mod support;

use serde_json::{Value, json};
use support::{rate, rule, shown};

fn state(state: &str, component: Option<&str>, conditions: &[&str]) -> Value {
    let mut fields = json!({ "state": state });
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

fn amount(amount: u64, component: Option<&str>) -> Value {
    let mut fields = json!({
        "state": "value",
        "value": { "type": "amount", "amount": amount, "currency": "KRW" }
    });
    if let (Some(fields), Some(component)) = (fields.as_object_mut(), component) {
        fields.insert("component".to_owned(), json!(component));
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
fn every_state_shows_its_kind_and_word() {
    let states = [
        ("exempt", "비과세"),
        ("deferred", "과세이연"),
        ("unlimited", "한도 없음"),
        ("no_enrollment_requirement", "가입 제한 없음"),
        ("allowed", "가능"),
        ("ineligible", "불가"),
    ];

    for (id, word) in states {
        assert_eq!(
            cell(vec![state(id, None, &[])]).unwrap(),
            json!({ "kind": id, "text": word }),
            "{id}"
        );
    }
}

#[test]
fn entries_with_the_shown_state_are_counted_as_shown() {
    let entries = vec![
        state("exempt", None, &["조건 가"]),
        state("exempt", Some("income_tax"), &["조건 나"]),
    ];

    assert_eq!(
        cell(entries).unwrap(),
        json!({ "kind": "exempt", "text": "비과세" })
    );
}

#[test]
fn the_first_state_is_shown_and_a_different_state_is_footnoted() {
    let entries = vec![
        state("deferred", Some("income_tax"), &[]),
        state("exempt", Some("local_income_tax"), &[]),
    ];

    assert_eq!(
        cell(entries).unwrap(),
        json!({ "kind": "deferred", "text": "과세이연", "footnotes": ["지방소득세 비과세"] })
    );
}

#[test]
fn a_state_is_shown_before_an_amount_listed_first() {
    let entries = vec![
        amount(10_000, None),
        state("exempt", Some("income_tax"), &[]),
    ];

    assert_eq!(
        cell(entries).unwrap(),
        json!({ "kind": "exempt", "text": "비과세", "footnotes": ["1만원"] })
    );
}

#[test]
fn a_foreign_rate_beside_a_domestic_state_is_footnoted() {
    let mut foreign = rate("0.0215", "dividend");
    foreign["component"] = json!("foreign_withholding_tax");
    let entries = vec![state("exempt", Some("income_tax"), &[]), foreign];

    assert_eq!(
        cell(entries).unwrap(),
        json!({ "kind": "exempt", "text": "비과세", "footnotes": ["외국 원천징수세 배당금의 2.15%"] })
    );
}

#[test]
fn a_domestic_rate_on_an_amount_is_left_to_the_rate_step() {
    let entries = vec![
        state("exempt", Some("income_tax"), &[]),
        rate("0.1", "dividend"),
    ];

    assert_ne!(cell(entries).unwrap()["kind"], json!("exempt"));
}
