mod support;

use std::collections::BTreeSet;

use matrix_query::{Matrix, RuledMetricsQuery, Scope};
use matrix_view::{CubeQuery, CubeView, cube};

#[test]
fn the_data_makes_a_cube_of_a_cell_per_account_product_and_ruled_metric() {
    let files = support::files("data").unwrap();
    let matrix = Matrix::new(&files.input()).unwrap();
    let taxonomy = matrix.taxonomy();

    let mut cubes = 0;
    for date in files.rule_dates().unwrap() {
        for include_pending in [false, true] {
            let model = cube(
                &matrix,
                &CubeQuery {
                    date: &date,
                    accounts: None,
                    view: &CubeView::Full,
                    include_pending,
                },
            )
            .unwrap();
            let ruled = matrix
                .ruled_metrics(&RuledMetricsQuery {
                    date: &date,
                    accounts: None,
                    include_pending,
                    include_unverified: false,
                })
                .unwrap();
            let metrics = taxonomy
                .metrics()
                .iter()
                .filter(|metric| {
                    metric.scope() == Scope::Combination && ruled.contains(&metric.id())
                })
                .count();
            let places: BTreeSet<[i32; 3]> = model.cells().iter().map(|cell| cell.at()).collect();

            assert_eq!(
                model.cells().len(),
                model.accounts().len() * taxonomy.products().len() * metrics,
                "{date} {include_pending}"
            );
            assert_eq!(
                places.len(),
                model.cells().len(),
                "{date} {include_pending}"
            );
            cubes += 1;
        }
    }

    assert!(cubes > 0);
}
