mod support;

use matrix_query::{CellQuery, GridQuery, GridSlice, Matrix, Scope};
use serde_json::{Value, json};

const DATASETS: [&str; 2] = ["tests/contract/data", "data"];

fn matrix(dir: &str) -> Result<Matrix, String> {
    let files = support::files(dir)?;
    Matrix::new(&files.input()).map_err(|error| error.to_string())
}

fn grid(matrix: &Matrix, query: &GridQuery<'_>) -> Result<Value, String> {
    let result = matrix.grid(query).map_err(|error| error.to_string())?;
    serde_json::to_value(result).map_err(|error| error.to_string())
}

fn cell(matrix: &Matrix, query: &CellQuery<'_>) -> Result<Value, String> {
    let result = matrix.cell(query).map_err(|error| error.to_string())?;
    serde_json::to_value(result).map_err(|error| error.to_string())
}

fn ids(value: &Value) -> Vec<&str> {
    value
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect()
}

/// The two cell lists a grid of `accounts` must hold: every product and
/// metric the filters keep, in taxonomy order, each asked as a cell query.
fn expected_cells(
    matrix: &Matrix,
    query: &GridQuery<'_>,
    accounts: &[&str],
    keep_product: impl Fn(&str) -> bool,
    keep_metric: impl Fn(&str, Scope) -> bool,
) -> Result<(Vec<Value>, Vec<Value>), String> {
    let taxonomy = matrix.taxonomy();
    let mut combination = Vec::new();
    let mut account_cells = Vec::new();
    for &account in accounts {
        let ask = |product, metric| {
            cell(
                matrix,
                &CellQuery {
                    date: query.date,
                    account,
                    product,
                    metric,
                    include_pending: query.include_pending,
                    include_unverified: query.include_unverified,
                },
            )
        };
        for product in taxonomy.products().iter().filter(|p| keep_product(p.id())) {
            for metric in taxonomy.metrics() {
                if metric.scope() == Scope::Combination && keep_metric(metric.id(), metric.scope())
                {
                    let result = ask(Some(product.id()), metric.id())?;
                    combination.push(json!({
                        "account": account,
                        "product": product.id(),
                        "metric": metric.id(),
                        "result": result,
                    }));
                }
            }
        }
        for metric in taxonomy.metrics() {
            if metric.scope() == Scope::Account && keep_metric(metric.id(), metric.scope()) {
                let result = ask(None, metric.id())?;
                account_cells
                    .push(json!({"account": account, "metric": metric.id(), "result": result}));
            }
        }
    }
    Ok((combination, account_cells))
}

fn all_accounts(matrix: &Matrix) -> Vec<&str> {
    matrix
        .taxonomy()
        .accounts()
        .iter()
        .map(|account| account.id())
        .collect()
}

#[test]
fn every_cell_of_the_full_grid_is_the_cell_query_of_its_coordinates() {
    for dir in DATASETS {
        let matrix = matrix(dir).unwrap();
        let accounts = all_accounts(&matrix);
        for (include_pending, include_unverified) in [(false, false), (true, true)] {
            let query = GridQuery {
                date: "2026-01-01",
                accounts: Some(&accounts),
                slice: None,
                include_pending,
                include_unverified,
            };
            let result = grid(&matrix, &query).unwrap();
            let (combination, account) =
                expected_cells(&matrix, &query, &accounts, |_| true, |_, _| true).unwrap();

            assert_eq!(ids(&result["accounts"]), accounts, "{dir}");
            assert_eq!(result["combination"], json!(combination), "{dir}");
            assert_eq!(result["account"], json!(account), "{dir}");
        }
    }
}

#[test]
fn given_accounts_are_deduplicated_in_taxonomy_order_and_the_rest_left_out() {
    let matrix = matrix("tests/contract/data").unwrap();
    let all = all_accounts(&matrix);
    let (first, last) = (all[0], all[all.len() - 1]);
    let given = [last, first, last];

    let result = grid(
        &matrix,
        &GridQuery {
            date: "2026-01-01",
            accounts: Some(&given),
            slice: None,
            include_pending: false,
            include_unverified: false,
        },
    )
    .unwrap();

    assert_eq!(ids(&result["accounts"]), [first, last]);
    for list in ["combination", "account"] {
        for item in result[list].as_array().unwrap() {
            assert!([first, last].contains(&item["account"].as_str().unwrap()));
        }
    }
}

#[test]
fn an_empty_account_list_selects_no_account() {
    let matrix = matrix("tests/contract/data").unwrap();

    let result = grid(
        &matrix,
        &GridQuery {
            date: "2026-01-01",
            accounts: Some(&[]),
            slice: None,
            include_pending: false,
            include_unverified: false,
        },
    )
    .unwrap();

    assert_eq!(
        result,
        json!({"accounts": [], "combination": [], "account": []})
    );
}

fn default_grid(
    matrix: &Matrix,
    include_pending: bool,
    include_unverified: bool,
) -> Result<Value, String> {
    grid(
        matrix,
        &GridQuery {
            date: "2026-01-01",
            accounts: None,
            slice: None,
            include_pending,
            include_unverified,
        },
    )
}

#[test]
fn by_default_only_accounts_with_a_rule_in_effect_that_is_not_pending_are_selected() {
    let files = support::files("data").unwrap();
    let matrix = Matrix::new(&files.input()).unwrap();
    let in_effect: Vec<Value> = files
        .recorded_rules()
        .unwrap()
        .into_iter()
        .filter(|rule| {
            let text = |key: &str| rule[key].as_str().unwrap_or_default().to_owned();
            text("effective_from").as_str() <= "2026-01-01"
                && rule["effective_to"]
                    .as_str()
                    .is_none_or(|end| "2026-01-01" < end)
                && !["proposed", "passed"].contains(&text("legal_status").as_str())
        })
        .collect();
    let expected: Vec<&str> = all_accounts(&matrix)
        .into_iter()
        .filter(|account| {
            in_effect
                .iter()
                .any(|rule| ids(&rule["accounts"]).contains(account))
        })
        .collect();

    assert!(!expected.is_empty() && expected.len() < all_accounts(&matrix).len());
    for (include_pending, include_unverified) in [(false, false), (true, true)] {
        let result = default_grid(&matrix, include_pending, include_unverified).unwrap();
        assert_eq!(ids(&result["accounts"]), expected);
    }
}

#[test]
fn an_account_with_only_a_pending_rule_is_not_selected_by_default() {
    let files = support::files("tests/contract/data").unwrap();
    let text = support::rules_file(&[
        support::rule("current", json!({"accounts": ["general"]})),
        support::rule(
            "pending",
            json!({"accounts": ["isa_brokerage"], "legal_status": "proposed"}),
        ),
        support::rule(
            "ended",
            json!({"accounts": ["sample_account_a"], "effective_to": "2026-01-01"}),
        ),
    ]);
    let mut input = files.input();
    input.rules = vec![("rules.json", &text)];
    let matrix = Matrix::new(&input).unwrap();

    for (include_pending, include_unverified) in [(false, false), (true, true)] {
        let result = default_grid(&matrix, include_pending, include_unverified).unwrap();
        assert_eq!(ids(&result["accounts"]), ["general"]);
    }
}

fn sliced(matrix: &Matrix, accounts: &[&str], slice: GridSlice<'_>) -> Result<Value, String> {
    grid(
        matrix,
        &GridQuery {
            date: "2026-01-01",
            accounts: Some(accounts),
            slice: Some(slice),
            include_pending: false,
            include_unverified: false,
        },
    )
}

fn assert_cells(result: &Value, cells: (Vec<Value>, Vec<Value>), label: &str) {
    assert_eq!(result["combination"], json!(cells.0), "{label}");
    assert_eq!(result["account"], json!(cells.1), "{label}");
}

fn plain(date: &str) -> GridQuery<'_> {
    GridQuery {
        date,
        accounts: None,
        slice: None,
        include_pending: false,
        include_unverified: false,
    }
}

#[test]
fn an_account_slice_keeps_the_cells_of_that_account() {
    for dir in DATASETS {
        let matrix = matrix(dir).unwrap();
        let accounts = all_accounts(&matrix);
        for &account in &accounts {
            let result = sliced(&matrix, &accounts, GridSlice::Account(account)).unwrap();
            let cells = expected_cells(
                &matrix,
                &plain("2026-01-01"),
                &[account],
                |_| true,
                |_, _| true,
            )
            .unwrap();

            assert_eq!(ids(&result["accounts"]), [account], "{dir} {account}");
            assert_cells(&result, cells, account);
        }
    }
}

#[test]
fn an_account_slice_of_an_account_not_selected_is_empty() {
    let matrix = matrix("tests/contract/data").unwrap();
    let all = all_accounts(&matrix);

    let result = sliced(&matrix, &all[..1], GridSlice::Account(all[1])).unwrap();

    assert_eq!(
        result,
        json!({"accounts": [], "combination": [], "account": []})
    );
}

#[test]
fn a_product_slice_keeps_only_the_combination_cells_of_that_product() {
    for dir in DATASETS {
        let matrix = matrix(dir).unwrap();
        let accounts = all_accounts(&matrix);
        for product in matrix.taxonomy().products() {
            let id = product.id();
            let result = sliced(&matrix, &accounts, GridSlice::Product(id)).unwrap();
            let cells = expected_cells(
                &matrix,
                &plain("2026-01-01"),
                &accounts,
                |product| product == id,
                |_, scope| scope == Scope::Combination,
            )
            .unwrap();

            assert_eq!(ids(&result["accounts"]), accounts, "{dir} {id}");
            assert_cells(&result, cells, id);
        }
    }
}

#[test]
fn a_metric_slice_keeps_only_the_cells_of_that_metric() {
    for dir in DATASETS {
        let matrix = matrix(dir).unwrap();
        let accounts = all_accounts(&matrix);
        for metric in matrix.taxonomy().metrics() {
            let id = metric.id();
            let result = sliced(&matrix, &accounts, GridSlice::Metric(id)).unwrap();
            let cells = expected_cells(
                &matrix,
                &plain("2026-01-01"),
                &accounts,
                |_| true,
                |metric, _| metric == id,
            )
            .unwrap();

            assert_eq!(ids(&result["accounts"]), accounts, "{dir} {id}");
            assert_cells(&result, cells, id);
        }
    }
}

#[test]
fn an_account_with_only_an_unverified_rule_is_selected_by_default() {
    let files = support::files("tests/contract/data").unwrap();
    let text = support::rules_file(&[support::rule(
        "unverified",
        json!({"accounts": ["isa_brokerage"], "review_status": "unverified"}),
    )]);
    let mut input = files.input();
    input.rules = vec![("rules.json", &text)];
    let matrix = Matrix::new(&input).unwrap();

    for include_unverified in [false, true] {
        let result = default_grid(&matrix, false, include_unverified).unwrap();
        assert_eq!(ids(&result["accounts"]), ["isa_brokerage"]);
    }
}

#[test]
fn a_grid_can_be_read_without_serializing_it() {
    let matrix = matrix("tests/contract/data").unwrap();
    let account = all_accounts(&matrix)[0];
    let taxonomy = matrix.taxonomy();
    let product = taxonomy.products()[0].id();
    let of_scope = |scope| {
        taxonomy
            .metrics()
            .iter()
            .find(|metric| metric.scope() == scope)
            .unwrap()
            .id()
    };
    let ask = |product, metric| {
        cell(
            &matrix,
            &CellQuery {
                date: "2026-01-01",
                account,
                product,
                metric,
                include_pending: false,
                include_unverified: false,
            },
        )
        .unwrap()
    };

    let result = matrix
        .grid(&GridQuery {
            date: "2026-01-01",
            accounts: Some(&[account]),
            slice: None,
            include_pending: false,
            include_unverified: false,
        })
        .unwrap();

    assert_eq!(result.accounts(), [account]);
    let first = &result.combination()[0];
    let metric = of_scope(Scope::Combination);
    assert_eq!(
        (first.account(), first.product(), first.metric()),
        (account, product, metric)
    );
    assert_eq!(
        serde_json::to_value(first.result()).unwrap(),
        ask(Some(product), metric)
    );
    let first = &result.account()[0];
    let metric = of_scope(Scope::Account);
    assert_eq!((first.account(), first.metric()), (account, metric));
    assert_eq!(
        serde_json::to_value(first.result()).unwrap(),
        ask(None, metric)
    );
}

#[test]
fn a_grid_query_can_be_reused_and_printed() {
    let matrix = matrix("tests/contract/data").unwrap();
    let slice = GridSlice::Metric("sample_limit");
    let query = GridQuery {
        date: "2026-01-01",
        accounts: None,
        slice: Some(slice),
        include_pending: false,
        include_unverified: false,
    };
    let pending = GridQuery {
        include_pending: true,
        ..query
    };

    assert!(matrix.grid(&query).is_ok());
    assert!(matrix.grid(&pending).is_ok());
    assert!(matches!(slice, GridSlice::Metric("sample_limit")));
    assert!(format!("{query:?}").contains("sample_limit"));
}
