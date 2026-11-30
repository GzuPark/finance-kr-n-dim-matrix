mod support;

use matrix_query::{CellQuery, GridQuery, Matrix, RuledMetricsQuery};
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
fn pending_and_unverified_rules_count_once_the_query_includes_them() {
    let matrix = matrix(&[
        support::rule("proposed", json!({"legal_status": "proposed"})),
        support::rule(
            "unverified",
            json!({"metric": "enrollment_requirement", "review_status": "unverified"}),
        ),
    ])
    .unwrap();
    let mut pending = query(None, "sample_limit");
    pending.include_pending = true;
    let mut unverified = query(None, "enrollment_requirement");
    unverified.include_unverified = true;

    assert!(matrix.ruled(&pending).unwrap());
    assert!(matrix.ruled(&unverified).unwrap());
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

fn metrics_of(matrix: &Matrix, accounts: Option<&[&str]>) -> Result<Vec<String>, String> {
    matrix
        .ruled_metrics(&RuledMetricsQuery {
            date: "2026-01-01",
            accounts,
            include_pending: false,
            include_unverified: false,
        })
        .map(|metrics| metrics.into_iter().map(str::to_owned).collect())
        .map_err(|error| error.to_string())
}

#[test]
fn metrics_with_only_unruled_cells_and_inherited_ineligible_answers_are_left_out() {
    let matrix = matrix(&[
        barred(),
        support::rule(
            "fee",
            json!({"metric": "sample_fee", "products": ["kr_stock_kospi"]}),
        ),
    ])
    .unwrap();

    assert_eq!(
        metrics_of(&matrix, Some(&["general"])).unwrap(),
        ["eligibility", "sample_fee"]
    );
}

#[test]
fn a_metric_whose_only_rule_an_ineligible_combination_hides_stays() {
    let matrix = matrix(&[
        barred(),
        support::rule(
            "hidden",
            json!({"metric": "sample_display", "products": ["sample_product"]}),
        ),
    ])
    .unwrap();

    assert_eq!(
        metrics_of(&matrix, Some(&["general"])).unwrap(),
        ["eligibility", "sample_display"]
    );
}

#[test]
fn rules_of_accounts_left_out_do_not_keep_a_metric() {
    let matrix = matrix(&[
        support::rule("general_limit", json!({})),
        support::rule(
            "isa_requirement",
            json!({"accounts": ["isa_brokerage"], "metric": "enrollment_requirement"}),
        ),
    ])
    .unwrap();

    assert_eq!(
        metrics_of(&matrix, Some(&["general"])).unwrap(),
        ["sample_limit"]
    );
    assert_eq!(
        metrics_of(&matrix, None).unwrap(),
        ["sample_limit", "enrollment_requirement"]
    );
}

#[test]
fn a_metric_only_pending_or_unverified_rules_answer_stays_once_the_query_includes_them() {
    let matrix = matrix(&[
        support::rule("proposed", json!({"legal_status": "proposed"})),
        support::rule(
            "unverified",
            json!({"metric": "enrollment_requirement", "review_status": "unverified"}),
        ),
    ])
    .unwrap();
    let metrics = |include_pending, include_unverified| {
        matrix
            .ruled_metrics(&RuledMetricsQuery {
                date: "2026-01-01",
                accounts: Some(&["general"]),
                include_pending,
                include_unverified,
            })
            .unwrap()
    };

    assert_eq!(metrics(false, false), Vec::<&str>::new());
    assert_eq!(metrics(true, false), ["sample_limit"]);
    assert_eq!(metrics(false, true), ["enrollment_requirement"]);
}

#[test]
fn an_invalid_metrics_query_is_the_grid_query_error() {
    let matrix = matrix(&[]).unwrap();
    let accounts: &[&str] = &["nowhere"];

    let error = matrix
        .ruled_metrics(&RuledMetricsQuery {
            date: "2026-13-01",
            accounts: Some(accounts),
            include_pending: false,
            include_unverified: false,
        })
        .unwrap_err();
    let grid_error = matrix
        .grid(&GridQuery {
            date: "2026-13-01",
            accounts: Some(accounts),
            slice: None,
            include_pending: false,
            include_unverified: false,
        })
        .unwrap_err();

    assert_eq!(error.to_string(), grid_error.to_string());
}

#[test]
fn in_the_real_data_metrics_without_a_rule_on_the_default_accounts_are_left_out() {
    let files = support::files("data").unwrap();
    let matrix = Matrix::new(&files.input()).unwrap();
    let text = |rule: &Value, key: &str| rule[key].as_str().unwrap_or_default().to_owned();
    let in_effect: Vec<Value> = files
        .recorded_rules()
        .unwrap()
        .into_iter()
        .filter(|rule| {
            text(rule, "effective_from").as_str() <= "2026-01-01"
                && rule["effective_to"]
                    .as_str()
                    .is_none_or(|end| "2026-01-01" < end)
                && !["proposed", "passed"].contains(&text(rule, "legal_status").as_str())
        })
        .collect();
    let accounts_of = |rule: &Value| -> Vec<String> {
        rule["accounts"]
            .as_array()
            .unwrap()
            .iter()
            .map(|id| id.as_str().unwrap().to_owned())
            .collect()
    };
    let defaults: Vec<String> = in_effect.iter().flat_map(accounts_of).collect();
    let expected: Vec<String> = files
        .taxonomy_members("metrics")
        .unwrap()
        .into_iter()
        .map(|(id, _)| id)
        .filter(|metric| {
            in_effect.iter().any(|rule| {
                text(rule, "metric") == *metric
                    && text(rule, "review_status") != "unverified"
                    && accounts_of(rule).iter().any(|id| defaults.contains(id))
            })
        })
        .collect();

    let kept = metrics_of(&matrix, None).unwrap();

    assert_eq!(kept, expected);
    assert!(kept.len() < matrix.taxonomy().metrics().len());
}
