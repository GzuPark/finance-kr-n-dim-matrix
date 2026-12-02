mod support;

use matrix_query::{DateKey, DiffGridQuery, DiffQuery, GridQuery, GridSlice, Matrix, QueryProblem};
use serde_json::Value;

const DATASETS: [&str; 2] = ["tests/contract/data", "data"];
const FROM: &str = "2020-01-01";
const TO: &str = "2026-01-01";

fn matrix(dir: &str) -> Result<Matrix, String> {
    let files = support::files(dir)?;
    Matrix::new(&files.input()).map_err(|error| error.to_string())
}

fn whole(from: &'static str, to: &'static str) -> DiffGridQuery<'static> {
    DiffGridQuery {
        from,
        to,
        accounts: None,
        slice: None,
        include_pending: false,
        include_unverified: false,
    }
}

fn json(value: &impl serde::Serialize) -> Result<Value, String> {
    serde_json::to_value(value).map_err(|error| error.to_string())
}

fn grid_accounts(matrix: &Matrix, date: &str) -> Result<Vec<String>, String> {
    let grid = matrix
        .grid(&GridQuery {
            date,
            accounts: None,
            slice: None,
            include_pending: false,
            include_unverified: false,
        })
        .map_err(|error| error.to_string())?;
    Ok(grid.accounts().to_vec())
}

#[test]
fn each_cell_of_a_diff_grid_is_the_diff_of_that_cell_between_the_two_dates() -> Result<(), String> {
    for dir in DATASETS {
        let matrix = matrix(dir)?;
        let grid = matrix
            .diff_grid(&whole(FROM, TO))
            .map_err(|error| error.to_string())?;
        assert!(!grid.combination().is_empty(), "{dir}");
        let diff = |account, product, metric| {
            let result = matrix
                .diff(&DiffQuery {
                    from: FROM,
                    to: TO,
                    account,
                    product,
                    metric,
                    include_pending: false,
                    include_unverified: false,
                })
                .map_err(|error| error.to_string())?;
            json(&result)
        };
        for cell in grid.combination() {
            let expected = diff(cell.account(), Some(cell.product()), cell.metric())?;
            assert_eq!(json(cell.result())?, expected, "{dir}");
        }
        for cell in grid.account() {
            let expected = diff(cell.account(), None, cell.metric())?;
            assert_eq!(json(cell.result())?, expected, "{dir}");
        }
    }
    Ok(())
}

#[test]
fn the_default_accounts_are_those_with_a_rule_in_effect_on_either_date() -> Result<(), String> {
    for dir in DATASETS {
        let matrix = matrix(dir)?;
        let grid = matrix
            .diff_grid(&whole(FROM, TO))
            .map_err(|error| error.to_string())?;
        let on_either: Vec<String> = matrix
            .taxonomy()
            .accounts()
            .iter()
            .map(|account| account.id().to_owned())
            .filter(|id| {
                [FROM, TO].iter().any(|date| {
                    grid_accounts(&matrix, date).is_ok_and(|accounts| accounts.contains(id))
                })
            })
            .collect();
        assert_eq!(grid.accounts(), on_either.as_slice(), "{dir}");
    }
    Ok(())
}

#[test]
fn a_diff_grid_keeps_only_the_slice_asked_for() -> Result<(), String> {
    let matrix = matrix("tests/contract/data")?;
    let query = DiffGridQuery {
        slice: Some(GridSlice::Metric("sample_fee")),
        ..whole(FROM, TO)
    };
    let grid = matrix
        .diff_grid(&query)
        .map_err(|error| error.to_string())?;

    assert!(!grid.combination().is_empty());
    assert!(
        grid.combination()
            .iter()
            .all(|cell| cell.metric() == "sample_fee")
    );
    assert!(grid.account().is_empty());
    Ok(())
}

#[test]
fn a_diff_grid_names_each_date_it_cannot_read_by_its_key() -> Result<(), String> {
    let matrix = matrix("tests/contract/data")?;
    let Err(error) = matrix.diff_grid(&whole("2026-13-01", "later")) else {
        return Err("the dates were read".to_owned());
    };

    assert_eq!(
        error.problems(),
        [
            QueryProblem::InvalidDate {
                key: DateKey::From,
                date: "2026-13-01".to_owned(),
            },
            QueryProblem::InvalidDate {
                key: DateKey::To,
                date: "later".to_owned(),
            },
        ]
    );
    Ok(())
}
