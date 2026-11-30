mod support;

use matrix_query::{CellQuery, Matrix};
use serde_json::{Value, json};

fn matrix(rules: &[Value]) -> Result<Matrix, String> {
    let files = support::files("tests/contract/data")?;
    let text = support::rules_file(rules);
    let mut input = files.input();
    input.rules = vec![("rules.json", &text)];
    Matrix::new(&input).map_err(|error| error.to_string())
}

fn query<'a>(product: Option<&'a str>, metric: &'a str) -> CellQuery<'a> {
    CellQuery {
        date: "2026-01-01",
        account: "general",
        product,
        metric,
        include_pending: false,
        include_unverified: false,
    }
}

fn barred() -> Value {
    support::rule(
        "barred",
        json!({"metric": "eligibility", "products": ["sample_product"], "state": "ineligible"}),
    )
}

#[test]
fn a_rule_of_the_metric_hidden_by_an_ineligible_combination_counts() {
    let matrix = matrix(&[
        barred(),
        support::rule(
            "hidden",
            json!({"metric": "sample_fee", "products": ["sample_product"]}),
        ),
    ])
    .unwrap();

    assert!(
        matrix
            .ruled(&query(Some("sample_product"), "sample_fee"))
            .unwrap()
    );
}

#[test]
fn an_ineligible_answer_inherited_from_eligibility_does_not_count() {
    let matrix = matrix(&[barred()]).unwrap();

    assert!(
        !matrix
            .ruled(&query(Some("sample_product"), "sample_fee"))
            .unwrap()
    );
}

#[test]
fn an_ineligible_answer_of_eligibility_itself_counts() {
    let matrix = matrix(&[barred()]).unwrap();

    assert!(
        matrix
            .ruled(&query(Some("sample_product"), "eligibility"))
            .unwrap()
    );
}

#[test]
fn a_cell_without_a_rule_of_its_metric_has_none() {
    let matrix = matrix(&[support::rule("account_level", json!({}))]).unwrap();

    assert!(
        !matrix
            .ruled(&query(None, "enrollment_requirement"))
            .unwrap()
    );
    assert!(matrix.ruled(&query(None, "sample_limit")).unwrap());
}

#[test]
fn rules_left_out_by_the_cell_query_do_not_count() {
    let matrix = matrix(&[
        support::rule("proposed", json!({"legal_status": "proposed"})),
        support::rule(
            "unverified",
            json!({"metric": "enrollment_requirement", "review_status": "unverified"}),
        ),
    ])
    .unwrap();

    assert!(!matrix.ruled(&query(None, "sample_limit")).unwrap());
    assert!(
        !matrix
            .ruled(&query(None, "enrollment_requirement"))
            .unwrap()
    );
}

#[test]
fn an_invalid_query_is_the_cell_query_error() {
    let matrix = matrix(&[]).unwrap();
    let invalid = query(None, "sample_fee");

    assert_eq!(
        matrix.ruled(&invalid).unwrap_err().to_string(),
        matrix.cell(&invalid).unwrap_err().to_string()
    );
}
