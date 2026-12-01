mod support;

use std::collections::BTreeSet;

use matrix_query::{Matrix, RuledMetricsQuery, Scope};
use matrix_view::{Axis, CubeQuery, CubeView, SliceRef, cube};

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
                    selection: None,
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

fn query<'a>(date: &'a str, view: &'a CubeView) -> CubeQuery<'a> {
    CubeQuery {
        date,
        accounts: None,
        view,
        selection: None,
        include_pending: false,
    }
}

#[test]
fn every_slice_the_data_lists_pulls_out_cells_without_two_in_one_place() {
    let files = support::files("data").unwrap();
    let matrix = Matrix::new(&files.input()).unwrap();

    let mut slices = 0;
    for date in files.rule_dates().unwrap() {
        let whole = cube(&matrix, &query(&date, &CubeView::Full)).unwrap();
        for (axis, slice) in [
            (Axis::Account, SliceRef::Account as fn(String) -> SliceRef),
            (Axis::Product, SliceRef::Product),
            (Axis::Metric, SliceRef::Metric),
        ] {
            for id in whole.sliceable().ids(axis) {
                let view = CubeView::Slice(slice(id.clone()));
                let model = cube(&matrix, &query(&date, &view)).unwrap();
                let places: BTreeSet<[i32; 3]> =
                    model.cells().iter().map(|cell| cell.at()).collect();

                assert!(
                    model.cells().iter().any(|cell| !cell.dimmed()),
                    "{date} {view:?}"
                );
                assert_eq!(places.len(), model.cells().len(), "{date} {view:?}");
                slices += 1;
            }
        }
    }

    assert!(slices > 0);
}

#[test]
fn every_slice_the_data_lists_keeps_the_frame_of_the_whole_cube() {
    let files = support::files("data").unwrap();
    let matrix = Matrix::new(&files.input()).unwrap();

    let mut slices = 0;
    for date in files.rule_dates().unwrap() {
        let whole = cube(&matrix, &query(&date, &CubeView::Full)).unwrap();
        for (axis, slice) in [
            (Axis::Account, SliceRef::Account as fn(String) -> SliceRef),
            (Axis::Product, SliceRef::Product),
            (Axis::Metric, SliceRef::Metric),
        ] {
            for id in whole.sliceable().ids(axis) {
                let view = CubeView::Slice(slice(id.clone()));
                let model = cube(&matrix, &query(&date, &view)).unwrap();

                assert_eq!(model.frame(), whole.frame(), "{date} {view:?}");
                slices += 1;
            }
        }
    }

    assert!(slices > 0);
}

#[test]
fn the_whole_cube_of_the_data_has_a_frame_on_every_rule_date() {
    let files = support::files("data").unwrap();
    let matrix = Matrix::new(&files.input()).unwrap();

    for date in files.rule_dates().unwrap() {
        let whole = cube(&matrix, &query(&date, &CubeView::Full)).unwrap();

        assert!(whole.frame().is_some(), "{date}");
    }
}
