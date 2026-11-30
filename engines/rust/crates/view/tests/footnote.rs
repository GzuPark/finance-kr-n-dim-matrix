mod support;

use serde_json::{Value, json};
use support::{rate, rule, shown};

/// What a cell shows whose one domestic entry is not applicable, so every
/// live foreign entry of `foreign` goes to the footnotes. An entry without a
/// component is a foreign withholding tax.
fn shown_beside_a_dash(foreign: &[Value]) -> Result<Value, String> {
    let mut rules = vec![rule("tax_a001", json!({ "state": "not_applicable" }))];
    for (index, fields) in foreign.iter().enumerate() {
        let mut fields = fields.clone();
        if let Some(fields) = fields.as_object_mut() {
            fields
                .entry("component")
                .or_insert_with(|| json!("foreign_withholding_tax"));
        }
        rules.push(rule(&format!("tax_b{index:03}"), fields));
    }
    shown(&rules, None)
}

fn dash_with(footnotes: Value) -> Value {
    json!({ "kind": "not_applicable", "text": "—", "footnotes": footnotes })
}

#[test]
fn a_foreign_rate_is_footnoted_with_its_component_and_base() {
    assert_eq!(
        shown_beside_a_dash(&[rate("0.0215", "dividend")]).unwrap(),
        dash_with(json!(["외국 원천징수세 배당금의 2.15%"]))
    );
}

#[test]
fn every_base_has_its_word() {
    let words = [
        ("sale_proceeds", "매도 거래대금의"),
        ("trade_amount", "거래대금의"),
        ("capital_gain", "양도소득과세표준의"),
        ("fund_sale_gain", "집합투자증권 매도 배당소득금액의"),
        ("dividend", "배당금의"),
        ("income_over_allowance", "비과세 한도를 넘는 소득의"),
        ("contribution", "납입액의"),
        ("taxable_withdrawal", "과세 대상 인출액의"),
        ("account_balance", "적립금의"),
        ("withheld_income_tax", "원천징수하는 소득세의"),
        ("income_tax_credit", "공제되는 소득세액의"),
        ("retirement_income_tax", "이연된 퇴직소득세의"),
        ("foreign_tax_paid", "외국에 낸 세액의"),
    ];

    for (base, word) in words {
        assert_eq!(
            shown_beside_a_dash(&[rate("0.01", base)]).unwrap(),
            dash_with(json!([format!("외국 원천징수세 {word} 1%")])),
            "{base}"
        );
    }
}

#[test]
fn conditions_follow_the_value_in_parentheses_in_recorded_order() {
    let mut conditional = rate("0.01", "dividend");
    conditional["conditions"] = json!(["조건 나", "조건 가"]);

    assert_eq!(
        shown_beside_a_dash(&[conditional]).unwrap(),
        dash_with(json!(["외국 원천징수세 배당금의 1% (조건 나, 조건 가)"]))
    );
}

#[test]
fn an_amount_a_duration_and_a_sentence_are_footnoted_as_their_text() {
    let values = [
        json!({ "state": "value", "value": { "type": "amount", "amount": 150_000_000, "currency": "KRW" } }),
        json!({ "state": "value", "value": { "type": "duration", "years": 3 } }),
        json!({ "state": "value", "value": { "type": "text", "text": "가상 요건" } }),
    ];

    assert_eq!(
        shown_beside_a_dash(&values).unwrap(),
        dash_with(json!([
            "외국 원천징수세 15,000만원",
            "외국 원천징수세 3년",
            "외국 원천징수세 가상 요건"
        ]))
    );
}

#[test]
fn a_state_is_footnoted_as_its_word() {
    let states = [
        "exempt",
        "deferred",
        "unlimited",
        "no_enrollment_requirement",
        "allowed",
        "ineligible",
    ]
    .map(|state| json!({ "state": state }));

    assert_eq!(
        shown_beside_a_dash(&states).unwrap(),
        dash_with(json!([
            "외국 원천징수세 비과세",
            "외국 원천징수세 과세이연",
            "외국 원천징수세 한도 없음",
            "외국 원천징수세 가입 제한 없음",
            "외국 원천징수세 가능",
            "외국 원천징수세 불가"
        ]))
    );
}

#[test]
fn foreign_entries_are_footnoted_in_listing_order() {
    let credit = {
        let mut credit = rate("0.38", "foreign_tax_paid");
        credit["component"] = json!("foreign_tax_credit");
        credit
    };

    assert_eq!(
        shown_beside_a_dash(&[credit, rate("0.0185", "dividend")]).unwrap(),
        dash_with(json!([
            "외국 원천징수세 배당금의 1.85%",
            "외국납부세액 차감 외국에 낸 세액의 38%"
        ]))
    );
}

#[test]
fn the_same_sentence_is_footnoted_once() {
    assert_eq!(
        shown_beside_a_dash(&[rate("0.01", "dividend"), rate("0.01", "dividend")]).unwrap(),
        dash_with(json!(["외국 원천징수세 배당금의 1%"]))
    );
}

#[test]
fn a_not_applicable_foreign_entry_is_not_footnoted() {
    assert_eq!(
        shown_beside_a_dash(&[json!({ "state": "not_applicable" })]).unwrap(),
        json!({ "kind": "not_applicable", "text": "—" })
    );
}

#[test]
fn an_amount_and_a_duration_written_as_whole_floats_are_read() {
    let values = [
        json!({ "state": "value", "value": { "type": "amount", "amount": 1e8, "currency": "KRW" } }),
        json!({ "state": "value", "value": { "type": "duration", "years": 3.0 } }),
    ];

    assert_eq!(
        shown_beside_a_dash(&values).unwrap(),
        dash_with(json!(["외국 원천징수세 1억원", "외국 원천징수세 3년"]))
    );
}
