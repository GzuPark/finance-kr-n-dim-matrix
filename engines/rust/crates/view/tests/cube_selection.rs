mod support;

use matrix_query::Matrix;
use matrix_view::{CellRef, CubeModel, CubeQuery, CubeView, Look, SliceError, SliceRef, cube};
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

/// `tax` and `fee` have rules; `limit`, asked per account, has one for each
/// account.
fn matrix() -> Result<Matrix, String> {
    support::matrix(&[
        on("tax_a001", "general", "stock", "tax"),
        on("fee_a001", "pension", "bond", "fee"),
        limit("general"),
        limit("pension"),
    ])
}

fn cell(account: &str, product: Option<&str>, metric: &str) -> CellRef {
    CellRef {
        account: account.to_owned(),
        product: product.map(str::to_owned),
        metric: metric.to_owned(),
    }
}

/// The cube of `accounts` looked at as `view` with `selection` picked.
fn picked(
    accounts: &[&str],
    view: &CubeView,
    selection: Option<&CellRef>,
) -> Result<Result<CubeModel, SliceError>, String> {
    Ok(cube(
        &matrix()?,
        &CubeQuery {
            date: "2026-01-01",
            accounts: Some(accounts),
            view,
            selection,
            include_pending: false,
        },
    ))
}

/// The coordinates of every cell the model marks selected.
fn selected(model: &CubeModel) -> Vec<CellRef> {
    model
        .cells()
        .iter()
        .filter(|shown| shown.selected())
        .map(|shown| cell(shown.account(), shown.product(), shown.metric()))
        .collect()
}

const BOTH: [&str; 2] = ["general", "pension"];

#[test]
fn without_a_selection_no_cell_is_selected() {
    let model = picked(&BOTH, &CubeView::Full, None).unwrap().unwrap();

    assert!(selected(&model).is_empty());
}

#[test]
fn the_selected_cell_alone_is_marked() {
    let pick = cell("pension", Some("bond"), "fee");

    let model = picked(&BOTH, &CubeView::Full, Some(&pick))
        .unwrap()
        .unwrap();

    assert_eq!(selected(&model), [pick]);
}

#[test]
fn an_empty_cell_can_be_selected() {
    let pick = cell("general", Some("bond"), "tax");

    let model = picked(&BOTH, &CubeView::Full, Some(&pick))
        .unwrap()
        .unwrap();

    let marked = model.cells().iter().find(|shown| shown.selected()).unwrap();
    assert_eq!(marked.look(), Look::Empty);
}

#[test]
fn a_cell_of_a_slice_head_on_can_be_selected() {
    let pick = cell("general", Some("stock"), "tax");
    let view = CubeView::Front(SliceRef::Account("general".to_owned()));

    let model = picked(&BOTH, &view, Some(&pick)).unwrap().unwrap();

    assert_eq!(selected(&model), [pick]);
}

#[test]
fn a_cell_asked_per_account_can_be_selected_in_its_account_slice() {
    let pick = cell("general", None, "limit");
    let view = CubeView::Slice(SliceRef::Account("general".to_owned()));

    let model = picked(&BOTH, &view, Some(&pick)).unwrap().unwrap();

    assert_eq!(selected(&model), [pick]);
}

fn not_selectable(accounts: &[&str], view: &CubeView, pick: CellRef) -> Result<(), String> {
    match picked(accounts, view, Some(&pick))? {
        Err(SliceError::NotSelectable(cell)) if cell == pick => Ok(()),
        other => Err(format!("{other:?}")),
    }
}

#[test]
fn a_cell_the_cube_lacks_cannot_be_selected() {
    not_selectable(
        &BOTH,
        &CubeView::Full,
        cell("general", Some("nowhere"), "tax"),
    )
    .unwrap();
}

#[test]
fn a_cell_asked_per_account_cannot_be_selected_in_the_whole_cube() {
    not_selectable(&BOTH, &CubeView::Full, cell("general", None, "limit")).unwrap();
}

#[test]
fn a_cell_of_an_account_not_put_in_cannot_be_selected() {
    not_selectable(
        &["general"],
        &CubeView::Full,
        cell("pension", Some("bond"), "fee"),
    )
    .unwrap();
}

#[test]
fn a_dimmed_cell_cannot_be_selected() {
    let view = CubeView::Slice(SliceRef::Account("general".to_owned()));

    not_selectable(&BOTH, &view, cell("pension", Some("bond"), "fee")).unwrap();
}

#[test]
fn a_cell_that_cannot_be_selected_is_named_in_the_message() {
    let error = picked(
        &BOTH,
        &CubeView::Full,
        Some(&cell("general", None, "limit")),
    )
    .unwrap()
    .unwrap_err();

    assert_eq!(
        error.to_string(),
        r#"cell of account "general" and metric "limit" cannot be selected"#
    );
}
