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

    assert_eq!(cell(entries).unwrap(), Value::Null);
}

fn duration(years: u64) -> Value {
    json!({ "state": "value", "value": { "type": "duration", "years": years } })
}

fn sentence(text: &str) -> Value {
    json!({ "state": "value", "value": { "type": "text", "text": text } })
}

fn with_conditions(mut fields: Value, conditions: &[&str]) -> Value {
    if let Some(fields) = fields.as_object_mut() {
        fields.insert("conditions".to_owned(), json!(conditions));
    }
    fields
}

#[test]
fn the_first_amount_is_shown_without_adding_and_the_others_are_footnoted() {
    let entries = vec![
        with_conditions(amount(0, None), &["조건 가"]),
        with_conditions(amount(300_000_000, None), &["조건 나"]),
    ];

    assert_eq!(
        cell(entries).unwrap(),
        json!({ "kind": "amount", "text": "0원", "footnotes": ["3억원 (조건 나)"] })
    );
}

#[test]
fn a_duration_is_shown_in_years() {
    assert_eq!(
        cell(vec![duration(6)]).unwrap(),
        json!({ "kind": "duration", "text": "6년" })
    );
}

#[test]
fn a_sentence_shows_a_requirement_and_not_its_text() {
    assert_eq!(
        cell(vec![sentence("가상 요건")]).unwrap(),
        json!({ "kind": "requirement", "text": "요건 있음" })
    );
}

#[test]
fn the_first_of_an_amount_a_duration_and_a_sentence_is_shown() {
    let entries = vec![
        with_conditions(duration(9), &["조건 가"]),
        amount(3_000_000, Some("income_tax")),
        sentence("가상 요건"),
    ];

    assert_eq!(
        cell(entries).unwrap(),
        json!({
            "kind": "duration",
            "text": "9년",
            "footnotes": ["가상 요건", "소득세 300만원"]
        })
    );
}

#[test]
fn an_amount_is_shown_before_a_rate_that_is_not_summed() {
    let mut stacked = rate("0.08", "withheld_income_tax");
    stacked["component"] = json!("income_tax");
    let entries = vec![stacked, amount(3_600_000, Some("local_income_tax"))];

    assert_eq!(
        cell(entries).unwrap(),
        json!({
            "kind": "amount",
            "text": "360만원",
            "footnotes": ["소득세 원천징수하는 소득세의 8%"]
        })
    );
}

fn foreign(mut fields: Value, component: &str) -> Value {
    if let Some(fields) = fields.as_object_mut() {
        fields.insert("component".to_owned(), json!(component));
    }
    fields
}

#[test]
fn a_foreign_only_state_is_shown_and_every_entry_is_footnoted() {
    let entries = vec![
        foreign(
            state("exempt", None, &["조건 가"]),
            "foreign_withholding_tax",
        ),
        foreign(
            state("exempt", None, &["조건 나"]),
            "foreign_withholding_tax",
        ),
        foreign(rate("0.38", "foreign_tax_paid"), "foreign_tax_credit"),
    ];

    assert_eq!(
        cell(entries).unwrap(),
        json!({
            "kind": "exempt",
            "text": "비과세",
            "footnotes": [
                "외국 원천징수세 비과세 (조건 가)",
                "외국 원천징수세 비과세 (조건 나)",
                "외국납부세액 차감 외국에 낸 세액의 38%"
            ]
        })
    );
}

#[test]
fn a_foreign_only_amount_is_shown_before_a_rate_and_is_footnoted() {
    let entries = vec![
        foreign(rate("0.0185", "dividend"), "foreign_withholding_tax"),
        foreign(amount(2_700_000, None), "foreign_withholding_tax"),
    ];

    assert_eq!(
        cell(entries).unwrap(),
        json!({
            "kind": "amount",
            "text": "270만원",
            "footnotes": ["외국 원천징수세 배당금의 1.85%", "외국 원천징수세 270만원"]
        })
    );
}

#[test]
fn a_foreign_only_sentence_shows_a_requirement_and_is_footnoted_as_written() {
    let entries = vec![foreign(sentence("가상 요건"), "foreign_withholding_tax")];

    assert_eq!(
        cell(entries).unwrap(),
        json!({
            "kind": "requirement",
            "text": "요건 있음",
            "footnotes": ["외국 원천징수세 가상 요건"]
        })
    );
}

#[test]
fn a_foreign_only_rate_is_left_to_the_rate_step() {
    let entries = vec![foreign(
        rate("0.0185", "dividend"),
        "foreign_withholding_tax",
    )];

    assert_eq!(cell(entries).unwrap(), Value::Null);
}

/// CELL_VALUE.md 계산 순서 7, "금액에 곱하는 기준".
const AMOUNT_BASES: [&str; 9] = [
    "sale_proceeds",
    "trade_amount",
    "capital_gain",
    "fund_sale_gain",
    "dividend",
    "income_over_allowance",
    "contribution",
    "taxable_withdrawal",
    "account_balance",
];

/// CELL_VALUE.md 계산 순서 7, "얹히는 기준" and "다른 세액에 곱하는 기준".
const OTHER_BASES: [&str; 4] = [
    "withheld_income_tax",
    "income_tax_credit",
    "retirement_income_tax",
    "foreign_tax_paid",
];

#[test]
fn every_base_of_the_schema_is_either_an_amount_base_or_another_base() {
    let mut listed: Vec<String> = AMOUNT_BASES
        .iter()
        .chain(OTHER_BASES.iter())
        .map(|base| (*base).to_owned())
        .collect();
    let mut schema = support::schema_bases().unwrap();
    listed.sort();
    schema.sort();

    assert_eq!(listed, schema);
}

#[test]
fn a_domestic_rate_on_any_amount_base_is_left_to_the_rate_step() {
    for base in AMOUNT_BASES {
        let entries = vec![state("exempt", Some("income_tax"), &[]), rate("0.01", base)];

        assert_eq!(cell(entries).unwrap(), Value::Null, "{base}");
    }
}

#[test]
fn a_domestic_rate_on_any_other_base_is_footnoted_beside_a_state() {
    for base in OTHER_BASES {
        let entries = vec![state("exempt", Some("income_tax"), &[]), rate("0.01", base)];
        let shown = cell(entries).unwrap();

        assert_eq!(shown["kind"], json!("exempt"), "{base}");
        assert_eq!(
            shown["footnotes"].as_array().map(Vec::len),
            Some(1),
            "{base}"
        );
    }
}
