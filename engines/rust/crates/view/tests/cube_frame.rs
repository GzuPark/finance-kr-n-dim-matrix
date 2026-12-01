mod support;

use matrix_view::{CubeQuery, CubeView, SliceRef, cube};
use serde_json::{Value, json};
use support::rule;

fn on(id: &str, account: &str, product: &str, metric: &str, fields: Value) -> Value {
    let mut rule = rule(id, fields);
    if let Some(rule) = rule.as_object_mut() {
        rule.insert("accounts".to_owned(), json!([account]));
        rule.insert("products".to_owned(), json!([product]));
        rule.insert("metric".to_owned(), json!(metric));
    }
    rule
}

fn rate() -> Value {
    json!({ "state": "value", "value": { "type": "rate", "rate": "0.1", "base": "dividend" } })
}

fn limit() -> Value {
    let mut limit = rule(
        "limit_a001",
        json!({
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

/// A block at `general`, `stock`, `tax` (x −10, y 20, z −10) and one at
/// `pension`, `bond`, `fee` (x 10, y 0, z 10), with `limit` asked per
/// account beside them.
fn rules() -> Vec<Value> {
    vec![
        on("tax_a001", "general", "stock", "tax", rate()),
        on("fee_a001", "pension", "bond", "fee", rate()),
        limit(),
    ]
}

const BOTH: [&str; 2] = ["general", "pension"];

/// The frame's lowest and highest corners.
type Corners = ([i32; 3], [i32; 3]);

/// The frame's two corners in the cube of `rules` seen in `view`.
fn frame(rules: &[Value], view: &CubeView) -> Result<Option<Corners>, String> {
    let matrix = support::matrix(rules)?;
    let model = cube(
        &matrix,
        &CubeQuery {
            date: "2026-01-01",
            accounts: Some(&BOTH),
            view,
            include_pending: false,
        },
    )
    .map_err(|error| error.to_string())?;
    Ok(model.frame().map(|frame| (frame.low(), frame.high())))
}

#[test]
fn the_frame_reaches_six_tenths_of_a_cell_past_the_outermost_blocks() {
    assert_eq!(
        frame(&rules(), &CubeView::Full).unwrap(),
        Some(([-22, -12, -22], [22, 32, 22]))
    );
}

#[test]
fn a_slice_leaves_the_frame_where_the_whole_cube_has_it() {
    let whole = frame(&rules(), &CubeView::Full).unwrap();
    for slice in [
        SliceRef::Account("general".to_owned()),
        SliceRef::Product("stock".to_owned()),
        SliceRef::Metric("tax".to_owned()),
        SliceRef::Metric("limit".to_owned()),
    ] {
        assert_eq!(
            frame(&rules(), &CubeView::Slice(slice.clone())).unwrap(),
            whole,
            "{slice:?}"
        );
    }
}

#[test]
fn a_front_view_has_no_frame() {
    let view = CubeView::Front(SliceRef::Metric("tax".to_owned()));

    assert_eq!(frame(&rules(), &view).unwrap(), None);
}

#[test]
fn a_cube_without_a_block_has_no_frame() {
    let empty = [on(
        "tax_a001",
        "general",
        "stock",
        "tax",
        json!({ "state": "not_applicable" }),
    )];

    assert_eq!(frame(&empty, &CubeView::Full).unwrap(), None);
}

#[test]
fn a_cube_without_a_metric_asked_per_account_and_product_has_no_frame() {
    assert_eq!(frame(&[limit()], &CubeView::Full).unwrap(), None);
}
