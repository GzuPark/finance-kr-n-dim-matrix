mod support;

use matrix_query::{
    CellQuery, DateKey, DiffQuery, GridQuery, GridSlice, IdKind, Matrix, QueryProblem,
};

fn matrix() -> Result<Matrix, String> {
    let files = support::files("tests/contract/data")?;
    Matrix::new(&files.input()).map_err(|error| error.to_string())
}

fn query<'a>(
    date: &'a str,
    account: &'a str,
    product: Option<&'a str>,
    metric: &'a str,
) -> CellQuery<'a> {
    CellQuery {
        date,
        account,
        product,
        metric,
        include_pending: false,
        include_unverified: false,
    }
}

fn problems(matrix: &Matrix, query: &CellQuery<'_>) -> Vec<QueryProblem> {
    match matrix.cell(query) {
        Ok(_) => Vec::new(),
        Err(error) => error.problems().to_vec(),
    }
}

fn invalid_date(date: &str) -> QueryProblem {
    QueryProblem::InvalidDate {
        key: DateKey::Date,
        date: date.to_owned(),
    }
}

#[test]
fn a_date_that_is_not_a_calendar_day_in_yyyy_mm_dd_is_an_invalid_date() {
    let matrix = matrix().unwrap();

    for date in [
        "2025-02-30",
        "2025-1-1",
        "2025-04-31",
        "2025-13-01",
        "2025-00-10",
        "2025-01-00",
        "2025-01-32",
        "20250101",
        "2025-01-01T00:00",
        " 2025-01-01",
        "２０２５-01-01",
        "",
    ] {
        assert_eq!(
            problems(&matrix, &query(date, "general", None, "sample_limit")),
            vec![invalid_date(date)],
            "{date:?}"
        );
    }
}

#[test]
fn february_29_is_a_date_only_in_a_leap_year() {
    let matrix = matrix().unwrap();
    let ask = |date| problems(&matrix, &query(date, "general", None, "sample_limit"));

    assert_eq!(ask("2024-02-29"), vec![]);
    assert_eq!(ask("2000-02-29"), vec![]);
    assert_eq!(ask("1900-02-29"), vec![invalid_date("1900-02-29")]);
    assert_eq!(ask("2025-02-29"), vec![invalid_date("2025-02-29")]);
}

fn unknown(kind: IdKind, id: &str) -> QueryProblem {
    QueryProblem::UnknownId {
        kind,
        id: id.to_owned(),
    }
}

#[test]
fn an_account_the_data_lacks_is_an_unknown_id() {
    let matrix = matrix().unwrap();

    assert_eq!(
        problems(
            &matrix,
            &query("2026-01-01", "no_such_account", None, "sample_limit")
        ),
        vec![unknown(IdKind::Account, "no_such_account")]
    );
}

#[test]
fn a_metric_the_data_lacks_is_an_unknown_id() {
    let matrix = matrix().unwrap();

    assert_eq!(
        problems(
            &matrix,
            &query("2026-01-01", "general", None, "no_such_metric")
        ),
        vec![unknown(IdKind::Metric, "no_such_metric")]
    );
}

#[test]
fn a_product_for_an_account_scope_metric_is_not_allowed() {
    let matrix = matrix().unwrap();

    assert_eq!(
        problems(
            &matrix,
            &query(
                "2026-01-01",
                "general",
                Some("kr_stock_kospi"),
                "sample_limit"
            )
        ),
        vec![QueryProblem::ProductNotAllowed {
            metric: "sample_limit".to_owned(),
            product: "kr_stock_kospi".to_owned(),
        }]
    );
}

#[test]
fn a_combination_scope_metric_without_a_product_requires_one() {
    let matrix = matrix().unwrap();

    assert_eq!(
        problems(
            &matrix,
            &query("2026-01-01", "general", None, "sell_transaction_tax")
        ),
        vec![QueryProblem::ProductRequired {
            metric: "sell_transaction_tax".to_owned(),
        }]
    );
}

#[test]
fn a_product_the_data_lacks_is_an_unknown_id() {
    let matrix = matrix().unwrap();

    assert_eq!(
        problems(
            &matrix,
            &query(
                "2026-01-01",
                "general",
                Some("no_such_product"),
                "sell_transaction_tax"
            )
        ),
        vec![unknown(IdKind::Product, "no_such_product")]
    );
}

#[test]
fn an_unknown_metric_still_checks_that_its_product_exists() {
    let matrix = matrix().unwrap();
    let ask = |product| {
        problems(
            &matrix,
            &query("2026-01-01", "general", product, "no_such_metric"),
        )
    };

    assert_eq!(
        ask(Some("no_such_product")),
        vec![
            unknown(IdKind::Metric, "no_such_metric"),
            unknown(IdKind::Product, "no_such_product"),
        ]
    );
    assert_eq!(
        ask(Some("kr_stock_kospi")),
        vec![unknown(IdKind::Metric, "no_such_metric")]
    );
    assert_eq!(ask(None), vec![unknown(IdKind::Metric, "no_such_metric")]);
}

#[test]
fn every_problem_is_reported_in_date_account_metric_product_order() {
    let matrix = matrix().unwrap();

    assert_eq!(
        problems(
            &matrix,
            &query(
                "2025-02-30",
                "no_such_account",
                Some("no_such_product"),
                "no_such_metric"
            )
        ),
        vec![
            invalid_date("2025-02-30"),
            unknown(IdKind::Account, "no_such_account"),
            unknown(IdKind::Metric, "no_such_metric"),
            unknown(IdKind::Product, "no_such_product"),
        ]
    );
    assert_eq!(
        problems(
            &matrix,
            &query("2025-1-1", "no_such_account", None, "sell_transaction_tax")
        ),
        vec![
            invalid_date("2025-1-1"),
            unknown(IdKind::Account, "no_such_account"),
            QueryProblem::ProductRequired {
                metric: "sell_transaction_tax".to_owned(),
            },
        ]
    );
}

#[test]
fn a_product_not_allowed_is_not_also_checked_for_existence() {
    let matrix = matrix().unwrap();

    assert_eq!(
        problems(
            &matrix,
            &query(
                "2026-01-01",
                "general",
                Some("no_such_product"),
                "sample_limit"
            )
        ),
        vec![QueryProblem::ProductNotAllowed {
            metric: "sample_limit".to_owned(),
            product: "no_such_product".to_owned(),
        }]
    );
}

#[test]
fn a_query_error_is_a_standard_error_with_a_line_per_problem() {
    let matrix = matrix().unwrap();
    let ask = |query: CellQuery<'_>| -> Result<(), Box<dyn std::error::Error>> {
        matrix.cell(&query)?;
        Ok(())
    };

    let message = ask(query(
        "2025-02-30",
        "no_such_account",
        Some("kr_stock_kospi"),
        "sample_limit",
    ))
    .err()
    .unwrap()
    .to_string();
    assert_eq!(
        message.lines().collect::<Vec<_>>(),
        [
            r#"date "2025-02-30" is not a calendar day in YYYY-MM-DD"#,
            r#"account "no_such_account" does not exist"#,
            r#"metric sample_limit is per account, so a product ("kr_stock_kospi") cannot be given"#,
        ]
    );
    let required = ask(query("2026-01-01", "general", None, "sell_transaction_tax"))
        .err()
        .unwrap()
        .to_string();
    assert_eq!(
        required,
        "metric sell_transaction_tax is per product, so a product is required"
    );
}

#[test]
fn a_query_error_quotes_values_as_json_does() {
    let matrix = matrix().unwrap();

    let message = matrix
        .cell(&query("2026-01-01", "a\u{7}\"b", None, "sample_limit"))
        .err()
        .unwrap()
        .to_string();
    assert_eq!(message, r#"account "a\u0007\"b" does not exist"#);
}

fn diff<'a>(from: &'a str, to: &'a str, account: &'a str, metric: &'a str) -> DiffQuery<'a> {
    DiffQuery {
        from,
        to,
        account,
        product: None,
        metric,
        include_pending: false,
        include_unverified: false,
    }
}

fn diff_problems(matrix: &Matrix, query: &DiffQuery<'_>) -> Vec<QueryProblem> {
    match matrix.diff(query) {
        Ok(_) => Vec::new(),
        Err(error) => error.problems().to_vec(),
    }
}

#[test]
fn a_diff_reports_each_invalid_date_under_its_key_before_the_other_problems() {
    let matrix = matrix().unwrap();

    assert_eq!(
        diff_problems(
            &matrix,
            &diff("2025-02-30", "2025-1-1", "no_such_account", "sample_limit")
        ),
        vec![
            QueryProblem::InvalidDate {
                key: DateKey::From,
                date: "2025-02-30".to_owned(),
            },
            QueryProblem::InvalidDate {
                key: DateKey::To,
                date: "2025-1-1".to_owned(),
            },
            unknown(IdKind::Account, "no_such_account"),
        ]
    );
}

#[test]
fn a_diff_checks_its_account_metric_and_product_as_a_cell_query_does() {
    let matrix = matrix().unwrap();

    assert_eq!(
        diff_problems(
            &matrix,
            &diff(
                "2025-01-01",
                "2026-01-01",
                "general",
                "sell_transaction_tax"
            )
        ),
        vec![QueryProblem::ProductRequired {
            metric: "sell_transaction_tax".to_owned(),
        }]
    );
}

#[test]
fn a_diff_from_a_date_later_than_or_equal_to_its_to_is_not_an_error() {
    let matrix = matrix().unwrap();

    for (from, to) in [("2026-01-01", "2025-01-01"), ("2026-01-01", "2026-01-01")] {
        assert_eq!(
            diff_problems(&matrix, &diff(from, to, "general", "sample_limit")),
            vec![],
            "{from} {to}"
        );
    }
}

#[test]
fn a_diff_error_names_the_key_of_each_invalid_date() {
    let matrix = matrix().unwrap();

    let message = matrix
        .diff(&diff("2025-02-30", "2025-1-1", "general", "sample_limit"))
        .err()
        .unwrap()
        .to_string();
    assert_eq!(
        message.lines().collect::<Vec<_>>(),
        [
            r#"from "2025-02-30" is not a calendar day in YYYY-MM-DD"#,
            r#"to "2025-1-1" is not a calendar day in YYYY-MM-DD"#,
        ]
    );
}

fn grid_problems(
    matrix: &Matrix,
    date: &str,
    accounts: Option<&[&str]>,
    slice: Option<GridSlice<'_>>,
) -> Vec<QueryProblem> {
    let query = GridQuery {
        date,
        accounts,
        slice,
        include_pending: false,
        include_unverified: false,
    };
    match matrix.grid(&query) {
        Ok(_) => Vec::new(),
        Err(error) => error.problems().to_vec(),
    }
}

#[test]
fn a_grid_reports_each_unknown_account_once_in_the_order_given() {
    let matrix = matrix().unwrap();

    assert_eq!(
        grid_problems(
            &matrix,
            "2026-01-01",
            Some(&["no_b", "general", "no_a", "no_b"]),
            None
        ),
        vec![
            unknown(IdKind::Account, "no_b"),
            unknown(IdKind::Account, "no_a"),
        ]
    );
}

#[test]
fn a_grid_slice_of_an_unknown_id_is_an_unknown_id_of_its_axis() {
    let matrix = matrix().unwrap();

    for (slice, kind) in [
        (GridSlice::Account("no_such"), IdKind::Account),
        (GridSlice::Product("no_such"), IdKind::Product),
        (GridSlice::Metric("no_such"), IdKind::Metric),
    ] {
        assert_eq!(
            grid_problems(&matrix, "2026-01-01", None, Some(slice)),
            vec![unknown(kind, "no_such")]
        );
    }
}

#[test]
fn a_grid_reports_every_problem_in_date_slice_accounts_order() {
    let matrix = matrix().unwrap();

    assert_eq!(
        grid_problems(
            &matrix,
            "2025-02-30",
            Some(&["no_such_account"]),
            Some(GridSlice::Product("no_such_product"))
        ),
        vec![
            invalid_date("2025-02-30"),
            unknown(IdKind::Product, "no_such_product"),
            unknown(IdKind::Account, "no_such_account"),
        ]
    );
}
