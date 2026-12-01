mod support;

use matrix_query::{DatasetText, Matrix};
use matrix_view::{Axis, CubeModel, CubeQuery, CubeView, Look, SliceError, SliceRef, Tone, cube};
use serde_json::{Value, json};
use support::rule;

fn on(id: &str, account: &str, product: &str, metric: &str) -> Value {
    rule(
        id,
        json!({
            "accounts": [account],
            "products": [product],
            "metric": metric,
            "state": "value",
            "value": { "type": "rate", "rate": "0.1", "base": "dividend" }
        }),
    )
}

fn limit(account: &str) -> Value {
    let mut limit = rule(
        &format!("limit_{account}"),
        json!({
            "accounts": [account],
            "metric": "limit",
            "state": "value",
            "value": { "type": "amount", "amount": 20_000_000, "currency": "KRW" }
        }),
    );
    if let Some(limit) = limit.as_object_mut() {
        limit.remove("products");
    }
    limit
}

/// `tax` and `fee` have rules and `eligibility` has none; `limit`, asked
/// per account, has one for each account.
fn matrix() -> Result<Matrix, String> {
    support::matrix(&[
        on("tax_a001", "general", "stock", "tax"),
        on("fee_a001", "pension", "bond", "fee"),
        limit("general"),
        limit("pension"),
    ])
}

const BOTH: [&str; 2] = ["general", "pension"];

fn model(accounts: &[&str]) -> Result<CubeModel, String> {
    cube(&matrix()?, &query(accounts, &CubeView::Full)).map_err(|error| error.to_string())
}

fn query<'a>(accounts: &'a [&'a str], view: &'a CubeView) -> CubeQuery<'a> {
    CubeQuery {
        date: "2026-01-01",
        accounts: Some(accounts),
        view,
        include_pending: false,
    }
}

#[test]
fn every_account_put_in_can_be_sliced() {
    assert_eq!(
        model(&BOTH).unwrap().sliceable().ids(Axis::Account),
        ["general", "pension"]
    );
}

#[test]
fn an_account_not_put_in_cannot_be_sliced() {
    assert_eq!(
        model(&["general"]).unwrap().sliceable().ids(Axis::Account),
        ["general"]
    );
}

#[test]
fn every_product_can_be_sliced() {
    assert_eq!(
        model(&BOTH).unwrap().sliceable().ids(Axis::Product),
        ["stock", "bond", "fund"]
    );
}

#[test]
fn the_cube_metrics_and_then_the_account_metrics_can_be_sliced_but_not_one_left_out() {
    assert_eq!(
        model(&BOTH).unwrap().sliceable().ids(Axis::Metric),
        ["tax", "fee", "limit"]
    );
}

#[test]
fn no_product_can_be_sliced_when_the_cube_has_no_metric() {
    let matrix = support::matrix(&[limit("general")]).unwrap();
    let model = cube(&matrix, &query(&BOTH, &CubeView::Full)).unwrap();

    assert!(model.sliceable().ids(Axis::Product).is_empty());
    assert_eq!(model.sliceable().ids(Axis::Metric), ["limit"]);
}

/// A cell as the tests read it: account, product, metric, place, dimmed.
type Seen = (String, Option<String>, String, [i32; 3], bool);

/// Every cell of the cube of both accounts in `view`. In quarter cells the
/// accounts sit at x −2 and 2, the products at y 4, 0 and −4, `tax` and `fee`
/// at z −2 and 2, and the row of `limit` at y −9 and z 0.
fn seen(view: &CubeView) -> Result<Vec<Seen>, String> {
    let model = cube(&matrix()?, &query(&BOTH, view)).map_err(|error| error.to_string())?;
    Ok(model
        .cells()
        .iter()
        .map(|cell| {
            (
                cell.account().to_owned(),
                cell.product().map(str::to_owned),
                cell.metric().to_owned(),
                cell.at(),
                cell.dimmed(),
            )
        })
        .collect())
}

/// The cells of `view` that `pulled` picks, with their place, and whether
/// every other cell is dimmed where the whole cube puts it.
fn split(view: &CubeView, pulled: impl Fn(&Seen) -> bool) -> Result<Vec<Seen>, String> {
    let full = seen(&CubeView::Full)?;
    let cells = seen(view)?;
    let (out, rest): (Vec<Seen>, Vec<Seen>) = cells.into_iter().partition(&pulled);
    for cell in &rest {
        let mut undimmed = cell.clone();
        undimmed.4 = false;
        if !cell.4 || !full.contains(&undimmed) {
            return Err(format!("{cell:?} is not dimmed in place"));
        }
    }
    Ok(out)
}

/// The cells of `view` that `pick` picks.
fn pulled(view: &CubeView, pick: impl Fn(&Seen) -> bool) -> Result<Vec<Seen>, String> {
    Ok(seen(view)?.into_iter().filter(pick).collect())
}

fn slice_of(slice: SliceRef) -> CubeView {
    CubeView::Slice(slice)
}

#[test]
fn the_whole_cube_dims_no_cell() {
    assert!(seen(&CubeView::Full).unwrap().iter().all(|cell| !cell.4));
}

#[test]
fn an_account_slice_pulls_its_cells_two_cells_left_of_the_cube() {
    let view = slice_of(SliceRef::Account("pension".to_owned()));
    let out = pulled(&view, |cell| cell.0 == "pension").unwrap();
    let cube: Vec<_> = out.iter().filter(|cell| cell.1.is_some()).collect();

    assert_eq!(cube.len(), 6);
    for cell in cube {
        assert!(!cell.4, "{cell:?}");
        assert_eq!(cell.3[0], -10, "{cell:?}");
    }
    let stock_fee = out
        .iter()
        .find(|cell| cell.1.as_deref() == Some("stock") && cell.2 == "fee");
    assert_eq!(stock_fee.map(|cell| cell.3), Some([-10, 4, 2]));
}

#[test]
fn an_account_slice_dims_the_other_cells_in_place() {
    let view = slice_of(SliceRef::Account("pension".to_owned()));

    assert!(split(&view, |cell| cell.0 == "pension").is_ok());
}

#[test]
fn a_product_slice_pulls_its_cells_two_cells_above_the_cube() {
    let view = slice_of(SliceRef::Product("bond".to_owned()));
    let out = pulled(&view, |cell| cell.1.as_deref() == Some("bond")).unwrap();

    let mut places: Vec<[i32; 3]> = out.iter().map(|cell| cell.3).collect();
    places.sort_unstable();
    assert_eq!(places, [[-2, 12, -2], [-2, 12, 2], [2, 12, -2], [2, 12, 2]]);
    assert!(out.iter().all(|cell| !cell.4));
}

#[test]
fn a_product_slice_dims_the_other_cells_in_place() {
    let view = slice_of(SliceRef::Product("bond".to_owned()));

    assert!(split(&view, |cell| cell.1.as_deref() == Some("bond")).is_ok());
}

#[test]
fn a_metric_slice_pulls_its_cells_two_cells_in_front_of_the_cube() {
    let view = slice_of(SliceRef::Metric("tax".to_owned()));
    let out = pulled(&view, |cell| cell.2 == "tax").unwrap();

    let mut places: Vec<[i32; 3]> = out.iter().map(|cell| cell.3).collect();
    places.sort_unstable();
    assert_eq!(
        places,
        [
            [-2, -4, 10],
            [-2, 0, 10],
            [-2, 4, 10],
            [2, -4, 10],
            [2, 0, 10],
            [2, 4, 10]
        ]
    );
    assert!(out.iter().all(|cell| !cell.4));
}

#[test]
fn a_metric_slice_dims_the_other_cells_in_place() {
    let view = slice_of(SliceRef::Metric("tax".to_owned()));

    assert!(split(&view, |cell| cell.2 == "tax").is_ok());
}

#[test]
fn a_front_view_places_the_cells_as_its_slice_does() {
    for slice in [
        SliceRef::Account("general".to_owned()),
        SliceRef::Product("stock".to_owned()),
        SliceRef::Metric("fee".to_owned()),
        SliceRef::Metric("limit".to_owned()),
    ] {
        assert_eq!(
            seen(&CubeView::Front(slice.clone())).unwrap(),
            seen(&CubeView::Slice(slice)).unwrap()
        );
    }
}

fn not_in_cube(view: &CubeView) -> Result<(Axis, String), String> {
    match cube(&matrix()?, &query(&["general"], view)) {
        Err(SliceError::NotInCube { axis, id }) => Ok((axis, id)),
        other => Err(format!("{other:?}")),
    }
}

#[test]
fn a_slice_of_an_account_not_put_in_is_not_in_the_cube() {
    let view = slice_of(SliceRef::Account("pension".to_owned()));

    assert_eq!(
        not_in_cube(&view).unwrap(),
        (Axis::Account, "pension".to_owned())
    );
}

#[test]
fn a_slice_of_an_id_the_taxonomy_lacks_is_not_in_the_cube() {
    let view = slice_of(SliceRef::Product("gold".to_owned()));

    assert_eq!(
        not_in_cube(&view).unwrap(),
        (Axis::Product, "gold".to_owned())
    );
}

#[test]
fn a_slice_of_a_metric_left_out_is_not_in_the_cube() {
    let view = CubeView::Front(SliceRef::Metric("eligibility".to_owned()));

    assert_eq!(
        not_in_cube(&view).unwrap(),
        (Axis::Metric, "eligibility".to_owned())
    );
}

/// The cells of metrics asked per account, as account, place, and dimmed.
fn plate(view: &CubeView) -> Result<Vec<(String, [i32; 3], bool)>, String> {
    Ok(seen(view)?
        .into_iter()
        .filter(|cell| cell.1.is_none())
        .map(|cell| (cell.0, cell.3, cell.4))
        .collect())
}

#[test]
fn an_account_slice_pulls_out_the_row_of_its_account_metrics_under_its_cells() {
    let view = slice_of(SliceRef::Account("pension".to_owned()));

    assert_eq!(
        plate(&view).unwrap(),
        [("pension".to_owned(), [-10, -9, 0], false)]
    );
}

#[test]
fn an_account_metric_slice_pulls_out_its_cell_of_every_account_in_one_row() {
    let view = slice_of(SliceRef::Metric("limit".to_owned()));

    assert_eq!(
        plate(&view).unwrap(),
        [
            ("general".to_owned(), [-2, -9, 8], false),
            ("pension".to_owned(), [2, -9, 8], false),
        ]
    );
}

#[test]
fn an_account_metric_slice_dims_every_cell_of_the_cube_in_place() {
    let view = slice_of(SliceRef::Metric("limit".to_owned()));

    assert!(split(&view, |cell| cell.1.is_none()).is_ok());
}

#[test]
fn the_whole_cube_and_a_product_or_cube_metric_slice_have_no_account_metric_cell() {
    for view in [
        CubeView::Full,
        slice_of(SliceRef::Product("stock".to_owned())),
        slice_of(SliceRef::Metric("tax".to_owned())),
    ] {
        assert!(plate(&view).unwrap().is_empty(), "{view:?}");
    }
}

#[test]
fn an_account_metric_cell_has_the_look_of_its_value() {
    let view = slice_of(SliceRef::Account("general".to_owned()));
    let model = cube(&matrix().unwrap(), &query(&BOTH, &view)).unwrap();
    let limit = model.cells().iter().find(|cell| cell.product().is_none());

    assert_eq!(
        limit.map(|cell| cell.look()),
        Some(Look::Block(Tone::Value))
    );
}

#[test]
fn the_account_metric_row_of_a_cube_without_products_sits_three_quarters_of_a_cell_below_the_centre()
 {
    let taxonomy = json!({
        "schema_version": 1,
        "accounts": [{ "id": "general", "name": "일반" }],
        "products": [],
        "metrics": [{ "id": "limit", "name": "한도", "scope": "account" }],
        "components": []
    })
    .to_string();
    let rules = json!({ "schema_version": 1, "rules": [limit("general")] }).to_string();
    let matrix = Matrix::new(&DatasetText {
        taxonomy: &taxonomy,
        sources: r#"{ "schema_version": 1, "sources": [] }"#,
        rules: vec![("rules.json", &rules)],
    })
    .unwrap();
    let view = slice_of(SliceRef::Metric("limit".to_owned()));
    let model = cube(&matrix, &query(&["general"], &view)).unwrap();

    let places: Vec<[i32; 3]> = model.cells().iter().map(|cell| cell.at()).collect();
    assert_eq!(places, [[0, -3, 8]]);
}
