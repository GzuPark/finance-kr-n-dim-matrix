mod support;

use matrix_query::{GridQuery, GridSlice, Matrix, RuledMetricsQuery};
use matrix_view::{Axis, Situation, Slice, SliceQuery, TableCell, TableQuery, slice, table};

/// The cell at `row` and `column` of a table of the slice.
fn cell_at<'a>(
    fixed: (Axis, &'a str),
    row: (Axis, &'a str),
    column: (Axis, &'a str),
) -> TableCell<'a> {
    let mut cell = TableCell {
        account: "",
        product: None,
        metric: "",
    };
    for (axis, id) in [fixed, row, column] {
        match axis {
            Axis::Account => cell.account = id,
            Axis::Product => cell.product = Some(id),
            Axis::Metric => cell.metric = id,
        }
    }
    cell
}

/// The slice's cells in reading order, the combination table first.
fn reading_order(shown: &Slice) -> Vec<TableCell<'_>> {
    let fixed = (shown.axis(), shown.id());
    shown
        .combination()
        .into_iter()
        .chain(shown.account())
        .flat_map(|one| {
            one.rows().iter().flat_map(move |row| {
                one.columns().iter().map(move |column| {
                    cell_at(
                        fixed,
                        (one.row_axis(), row.id()),
                        (one.column_axis(), column.id()),
                    )
                })
            })
        })
        .collect()
}

/// The rows and columns of each table of the slice, the combination one
/// first, as DISPLAY.md lays a slice out. A table without rows or columns
/// is left out.
fn expected_layout<'a>(
    at: GridSlice<'a>,
    accounts: &[&'a str],
    products: &[&'a str],
    combination: &[&'a str],
    plate: &[&'a str],
) -> (Vec<Vec<&'a str>>, Vec<Vec<&'a str>>) {
    let tables: Vec<(Vec<&str>, Vec<&str>)> = match at {
        GridSlice::Account(id) => vec![
            (products.to_vec(), combination.to_vec()),
            (vec![id], plate.to_vec()),
        ],
        GridSlice::Product(_) => vec![(combination.to_vec(), accounts.to_vec())],
        GridSlice::Metric(id) if combination.contains(&id) => {
            vec![(products.to_vec(), accounts.to_vec())]
        }
        GridSlice::Metric(id) => vec![(vec![id], accounts.to_vec())],
    };
    tables
        .into_iter()
        .filter(|(rows, columns)| !rows.is_empty() && !columns.is_empty())
        .unzip()
}

#[test]
fn every_slice_the_data_offers_shows_the_values_and_numbers_of_its_table() {
    let files = support::files("data").unwrap();
    let matrix = Matrix::new(&files.input()).unwrap();
    let taxonomy = matrix.taxonomy();
    let situations = std::iter::once(None).chain(Situation::selectable().iter().copied().map(Some));

    let mut slices = 0;
    for date in files.rule_dates().unwrap() {
        for include_pending in [false, true] {
            let grid = matrix
                .grid(&GridQuery {
                    date: &date,
                    accounts: None,
                    slice: None,
                    include_pending,
                    include_unverified: false,
                })
                .unwrap();
            let accounts: Vec<&str> = grid.accounts().iter().map(String::as_str).collect();
            let metrics = matrix
                .ruled_metrics(&RuledMetricsQuery {
                    date: &date,
                    accounts: None,
                    include_pending,
                    include_unverified: false,
                })
                .unwrap();
            let has_combination = metrics.iter().any(|id| {
                taxonomy.metrics().iter().any(|metric| {
                    metric.id() == *id && metric.scope() == matrix_query::Scope::Combination
                })
            });
            let of_scope = |scope| -> Vec<&str> {
                taxonomy
                    .metrics()
                    .iter()
                    .filter(|metric| metric.scope() == scope && metrics.contains(&metric.id()))
                    .map(|metric| metric.id())
                    .collect()
            };
            let combination = of_scope(matrix_query::Scope::Combination);
            let plate = of_scope(matrix_query::Scope::Account);
            let all_products: Vec<&str> = taxonomy
                .products()
                .iter()
                .map(|product| product.id())
                .collect();
            let products: Vec<&str> = if has_combination {
                taxonomy
                    .products()
                    .iter()
                    .map(|product| product.id())
                    .collect()
            } else {
                Vec::new()
            };
            let offered = accounts
                .iter()
                .map(|id| GridSlice::Account(id))
                .chain(products.iter().map(|id| GridSlice::Product(id)))
                .chain(metrics.iter().map(|id| GridSlice::Metric(id)));
            for at in offered {
                for situation in situations.clone() {
                    let query = SliceQuery {
                        date: &date,
                        accounts: None,
                        slice: at,
                        situation,
                        include_pending,
                    };
                    let shown = slice(&matrix, &query).unwrap();
                    let cells = reading_order(&shown);
                    let numbered = table(
                        &matrix,
                        &TableQuery {
                            date: &date,
                            situation,
                            include_pending,
                            include_unverified: false,
                            cells: &cells,
                        },
                    )
                    .unwrap();
                    let marked: Vec<_> = shown
                        .combination()
                        .into_iter()
                        .chain(shown.account())
                        .flat_map(|one| one.cells().iter().flatten())
                        .cloned()
                        .collect();

                    let (rows, columns) =
                        expected_layout(at, &accounts, &all_products, &combination, &plate);
                    let layout: Vec<(Vec<&str>, Vec<&str>)> = shown
                        .combination()
                        .into_iter()
                        .chain(shown.account())
                        .map(|one| {
                            (
                                one.rows().iter().map(|row| row.id()).collect(),
                                one.columns().iter().map(|column| column.id()).collect(),
                            )
                        })
                        .collect();
                    assert_eq!(
                        layout,
                        rows.into_iter().zip(columns).collect::<Vec<_>>(),
                        "{date} {at:?}"
                    );
                    assert!(!cells.is_empty(), "{date} {at:?}");
                    assert_eq!(marked, numbered.cells(), "{date} {at:?} {situation:?}");
                    assert_eq!(shown.footnotes(), numbered.footnotes(), "{date} {at:?}");
                    slices += 1;
                }
            }
        }
    }

    assert!(slices > 0);
}
