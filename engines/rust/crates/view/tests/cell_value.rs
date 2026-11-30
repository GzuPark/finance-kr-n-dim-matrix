mod support;

use serde_json::json;
use support::{rule, shown};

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
