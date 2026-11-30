mod support;

use serde_json::json;
use support::{rate, rule, shown};

#[test]
fn a_cell_without_rules_is_blank() {
    assert_eq!(
        shown(&[], None).unwrap(),
        json!({ "kind": "blank", "text": "" })
    );
}

#[test]
fn an_ineligible_cell_shows_unavailable() {
    let barred = rule(
        "barred_a001",
        json!({ "metric": "eligibility", "state": "ineligible" }),
    );

    assert_eq!(
        shown(&[barred], None).unwrap(),
        json!({ "kind": "ineligible", "text": "불가" })
    );
}

#[test]
fn a_cell_ineligible_by_a_proposed_rule_is_pending_with_one_footnote() {
    let barred = rule(
        "barred_a001",
        json!({ "metric": "eligibility", "state": "ineligible", "legal_status": "proposed" }),
    );

    assert_eq!(
        shown(&[barred], None).unwrap(),
        json!({ "kind": "ineligible", "text": "불가", "footnotes": ["시행되지 않은 안"], "pending": true })
    );
}

#[test]
fn a_cell_ineligible_by_a_passed_rule_is_pending() {
    let barred = rule(
        "barred_a001",
        json!({ "metric": "eligibility", "state": "ineligible", "legal_status": "passed" }),
    );

    assert_eq!(shown(&[barred], None).unwrap()["pending"], json!(true));
}

#[test]
fn a_cell_of_entries_of_an_unchosen_situation_only_is_blank() {
    let situational = rule(
        "tax_a001",
        json!({
            "state": "value",
            "value": { "type": "rate", "rate": "0.1", "base": "taxable_withdrawal" },
            "situation": "pension_over_threshold_separate",
            "conditions": ["가상 조건"]
        }),
    );

    assert_eq!(
        shown(&[situational], None).unwrap(),
        json!({ "kind": "blank", "text": "" })
    );
}

#[test]
fn a_cell_of_unknown_entries_only_is_blank() {
    let unknown = rule("tax_a001", json!({ "state": "unknown" }));

    assert_eq!(
        shown(&[unknown], None).unwrap(),
        json!({ "kind": "blank", "text": "" })
    );
}

#[test]
fn a_cell_whose_domestic_entries_are_all_not_applicable_shows_a_dash() {
    let rules = [
        rule(
            "tax_a001",
            json!({ "component": "income_tax", "state": "not_applicable" }),
        ),
        rule("tax_a002", json!({ "state": "not_applicable" })),
    ];

    assert_eq!(
        shown(&rules, None).unwrap(),
        json!({ "kind": "not_applicable", "text": "—" })
    );
}

#[test]
fn a_cell_of_not_applicable_foreign_entries_only_shows_a_dash() {
    let rules = [
        rule(
            "tax_a001",
            json!({ "component": "foreign_withholding_tax", "state": "not_applicable" }),
        ),
        rule(
            "tax_a002",
            json!({ "component": "foreign_tax_credit", "state": "not_applicable" }),
        ),
    ];

    assert_eq!(
        shown(&rules, None).unwrap(),
        json!({ "kind": "not_applicable", "text": "—" })
    );
}

#[test]
fn a_not_applicable_entry_beside_a_live_domestic_entry_is_not_a_dash() {
    let rules = [
        rule(
            "tax_a001",
            json!({ "component": "income_tax", "state": "not_applicable" }),
        ),
        rule("tax_a002", rate("0.1", "dividend")),
    ];

    assert_ne!(
        shown(&rules, None).unwrap()["kind"],
        json!("not_applicable")
    );
}

fn proposed(id: &str, mut fields: serde_json::Value) -> serde_json::Value {
    if let Some(fields) = fields.as_object_mut() {
        fields.insert("legal_status".to_owned(), json!("proposed"));
    }
    rule(id, fields)
}

#[test]
fn a_current_unknown_entry_hides_a_proposed_value() {
    let rules = [
        rule("tax_a001", json!({ "state": "unknown" })),
        proposed("tax_a002", json!({ "state": "not_applicable" })),
    ];

    assert_eq!(
        shown(&rules, None).unwrap(),
        json!({ "kind": "blank", "text": "" })
    );
}

#[test]
fn a_current_entry_hides_proposed_entries_from_the_footnotes() {
    let mut foreign = rate("0.01", "dividend");
    foreign["component"] = json!("foreign_withholding_tax");
    let rules = [
        rule("tax_a001", json!({ "state": "not_applicable" })),
        proposed("tax_a002", foreign),
    ];

    assert_eq!(
        shown(&rules, None).unwrap(),
        json!({ "kind": "not_applicable", "text": "—" })
    );
}

#[test]
fn a_cell_of_proposed_entries_only_is_pending_with_its_footnote_first() {
    let mut foreign = rate("0.01", "dividend");
    foreign["component"] = json!("foreign_withholding_tax");
    let rules = [
        proposed("tax_a001", json!({ "state": "not_applicable" })),
        proposed("tax_a002", foreign),
    ];

    assert_eq!(
        shown(&rules, None).unwrap(),
        json!({
            "kind": "not_applicable",
            "text": "—",
            "footnotes": ["시행되지 않은 안", "외국 원천징수세 배당금의 1%"],
            "pending": true
        })
    );
}

#[test]
fn a_blank_cell_of_proposed_entries_only_is_not_pending() {
    let rules = [proposed("tax_a001", json!({ "state": "unknown" }))];

    assert_eq!(
        shown(&rules, None).unwrap(),
        json!({ "kind": "blank", "text": "" })
    );
}

#[test]
fn a_caller_reads_what_a_cell_shows_without_serializing_it() {
    let barred = rule(
        "barred_a001",
        json!({ "metric": "eligibility", "state": "ineligible", "legal_status": "proposed" }),
    );
    let value = support::value_of(&[barred], None).unwrap().unwrap();

    assert_eq!(
        (
            value.kind(),
            value.text(),
            value.footnotes(),
            value.pending()
        ),
        (
            "ineligible",
            "불가",
            &["시행되지 않은 안".to_owned()][..],
            true
        )
    );
}

#[test]
fn a_blank_cell_reads_as_blank_without_footnotes_or_pending() {
    let value = support::value_of(&[], None).unwrap().unwrap();

    assert_eq!(
        (
            value.kind(),
            value.text(),
            value.footnotes(),
            value.pending()
        ),
        ("blank", "", &[][..], false)
    );
}
