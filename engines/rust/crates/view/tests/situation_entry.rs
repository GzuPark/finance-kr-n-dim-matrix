mod support;

use matrix_view::Situation;
use serde_json::{Value, json};
use support::{rule, shown};

const CHOSEN: Option<Situation> = Some(Situation::PensionOverThresholdSeparate);

fn rate(component: &str, rate: &str, base: &str, conditions: &[&str]) -> Value {
    json!({
        "component": component,
        "state": "value",
        "value": { "type": "rate", "rate": rate, "base": base },
        "conditions": conditions
    })
}

fn situational(mut fields: Value) -> Value {
    if let Some(fields) = fields.as_object_mut() {
        fields.insert(
            "situation".to_owned(),
            json!("pension_over_threshold_separate"),
        );
    }
    fields
}

/// The footnotes of a cell whose one domestic entry is not applicable, so the
/// foreign entries that remain after step 4 are footnoted.
fn footnotes(foreign: Vec<Value>, situation: Option<Situation>) -> Result<Value, String> {
    let mut rules = vec![rule("tax_a001", json!({ "state": "not_applicable" }))];
    for (index, fields) in foreign.into_iter().enumerate() {
        rules.push(rule(&format!("tax_b{index:03}"), fields));
    }
    let value = shown(&rules, situation)?;
    Ok(value.get("footnotes").cloned().unwrap_or(Value::Null))
}

#[test]
fn a_situation_entry_replaces_the_default_entry_of_its_component_and_base() {
    let entries = vec![
        rate(
            "foreign_withholding_tax",
            "0.01",
            "dividend",
            &["기본 조건"],
        ),
        situational(rate(
            "foreign_withholding_tax",
            "0.02",
            "dividend",
            &["상황 조건"],
        )),
    ];

    assert_eq!(
        footnotes(entries, CHOSEN).unwrap(),
        json!(["외국 원천징수세 배당금의 2% (상황 조건)"])
    );
}

#[test]
fn a_default_entry_of_another_base_stays() {
    let entries = vec![
        rate(
            "foreign_withholding_tax",
            "0.01",
            "foreign_tax_paid",
            &["기본 조건"],
        ),
        situational(rate(
            "foreign_withholding_tax",
            "0.02",
            "dividend",
            &["상황 조건"],
        )),
    ];

    assert_eq!(
        footnotes(entries, CHOSEN).unwrap(),
        json!([
            "외국 원천징수세 외국에 낸 세액의 1% (기본 조건)",
            "외국 원천징수세 배당금의 2% (상황 조건)"
        ])
    );
}

#[test]
fn a_default_entry_of_another_component_stays() {
    let entries = vec![
        rate("foreign_tax_credit", "0.01", "dividend", &["기본 조건"]),
        situational(rate(
            "foreign_withholding_tax",
            "0.02",
            "dividend",
            &["상황 조건"],
        )),
    ];

    assert_eq!(
        footnotes(entries, CHOSEN).unwrap(),
        json!([
            "외국 원천징수세 배당금의 2% (상황 조건)",
            "외국납부세액 차감 배당금의 1% (기본 조건)"
        ])
    );
}

#[test]
fn without_a_chosen_situation_the_default_entry_stays() {
    let entries = vec![
        rate(
            "foreign_withholding_tax",
            "0.01",
            "dividend",
            &["기본 조건"],
        ),
        situational(rate(
            "foreign_withholding_tax",
            "0.02",
            "dividend",
            &["상황 조건"],
        )),
    ];

    assert_eq!(
        footnotes(entries, None).unwrap(),
        json!(["외국 원천징수세 배당금의 1% (기본 조건)"])
    );
}
