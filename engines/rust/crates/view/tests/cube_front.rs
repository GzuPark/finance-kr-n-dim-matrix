mod support;

use matrix_query::{GridSlice, Matrix};
use matrix_view::{
    Axis, CubeModel, CubeQuery, CubeView, MarkedCell, SliceQuery, SliceRef, cube, slice,
};
use serde_json::{Value, json};
use support::rule;

fn on(id: &str, account: &str, product: &str, metric: &str, value: Value) -> Value {
    rule(
        id,
        json!({
            "accounts": [account],
            "products": [product],
            "metric": metric,
            "state": "value",
            "value": value
        }),
    )
}

fn rate(rate: &str) -> Value {
    json!({ "type": "rate", "rate": rate, "base": "dividend" })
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

/// `tax` and `fee` have rules and `eligibility` has none. The `tax` of
/// `general` and `bond` has a footnote. `limit`, asked per account, has a
/// rule for `general` only.
fn matrix() -> Result<Matrix, String> {
    support::matrix(&[
        on("tax_a001", "general", "stock", "tax", rate("0.1")),
        on("tax_a002", "general", "bond", "tax", rate("0.2")),
        on(
            "tax_a003",
            "general",
            "bond",
            "tax",
            json!({ "type": "amount", "amount": 2_500_000, "currency": "KRW" }),
        ),
        on("fee_a001", "pension", "bond", "fee", rate("0.01")),
        limit("general"),
    ])
}

const BOTH: [&str; 2] = ["general", "pension"];

fn model(view: &CubeView) -> Result<CubeModel, String> {
    cube(
        &matrix()?,
        &CubeQuery {
            date: "2026-01-01",
            accounts: Some(&BOTH),
            view,
            include_pending: false,
        },
    )
    .map_err(|error| error.to_string())
}

fn slices() -> [SliceRef; 4] {
    [
        SliceRef::Account("general".to_owned()),
        SliceRef::Product("bond".to_owned()),
        SliceRef::Metric("tax".to_owned()),
        SliceRef::Metric("limit".to_owned()),
    ]
}

#[test]
fn a_front_view_has_only_the_cells_of_its_slice() {
    for slice in slices() {
        let front = model(&CubeView::Front(slice.clone())).unwrap();
        let pulled = model(&CubeView::Slice(slice)).unwrap();
        let kept: Vec<[i32; 3]> = pulled
            .cells()
            .iter()
            .filter(|cell| !cell.dimmed())
            .map(|cell| cell.at())
            .collect();

        assert!(front.cells().iter().all(|cell| !cell.dimmed()));
        assert_eq!(
            front
                .cells()
                .iter()
                .map(|cell| cell.at())
                .collect::<Vec<_>>(),
            kept
        );
    }
}

/// Where the front of `slice` is seen from: the span of its cell centres,
/// the direction toward the viewer, the screen's up, and the width and
/// height of its cells, all in quarter cells.
type Seen = ([i32; 3], [i32; 3], [i32; 3], [i32; 3], i32, i32);

fn focus_of(slice: SliceRef) -> Result<Seen, String> {
    let model = model(&CubeView::Front(slice))?;
    let focus = model.focus().ok_or("no focus")?;
    Ok((
        focus.low(),
        focus.high(),
        focus.toward(),
        focus.up(),
        focus.width(),
        focus.height(),
    ))
}

#[test]
fn an_account_front_is_seen_from_the_left_with_its_account_metrics_below() {
    assert_eq!(
        focus_of(SliceRef::Account("general".to_owned())).unwrap(),
        ([-10, -9, -2], [-10, 4, 2], [-1, 0, 0], [0, 1, 0], 8, 17)
    );
}

#[test]
fn a_product_front_is_seen_from_above_with_the_back_at_the_top() {
    assert_eq!(
        focus_of(SliceRef::Product("bond".to_owned())).unwrap(),
        ([-2, 12, -2], [2, 12, 2], [0, 1, 0], [0, 0, -1], 8, 8)
    );
}

#[test]
fn a_metric_front_is_seen_from_the_front() {
    assert_eq!(
        focus_of(SliceRef::Metric("tax".to_owned())).unwrap(),
        ([-2, -4, 10], [2, 4, 10], [0, 0, 1], [0, 1, 0], 8, 12)
    );
}

#[test]
fn an_account_metric_front_is_seen_from_the_front() {
    assert_eq!(
        focus_of(SliceRef::Metric("limit".to_owned())).unwrap(),
        ([-2, -9, 8], [2, -9, 8], [0, 0, 1], [0, 1, 0], 8, 4)
    );
}

#[test]
fn only_a_front_view_has_a_focus() {
    let slice = SliceRef::Account("general".to_owned());

    assert!(model(&CubeView::Full).unwrap().focus().is_none());
    assert!(model(&CubeView::Slice(slice)).unwrap().focus().is_none());
}

/// A cell's coordinates: account, product, metric.
type At = (String, Option<String>, String);

/// The cells of the 2D table `slice` gives for the slice, by coordinates.
fn table_cells(slice_ref: &SliceRef) -> Result<Vec<(At, MarkedCell)>, String> {
    let id = slice_ref.id();
    let grid_slice = match slice_ref {
        SliceRef::Account(_) => GridSlice::Account(id),
        SliceRef::Product(_) => GridSlice::Product(id),
        SliceRef::Metric(_) => GridSlice::Metric(id),
    };
    let shown = slice(
        &matrix()?,
        &SliceQuery {
            date: "2026-01-01",
            accounts: Some(&BOTH),
            slice: grid_slice,
            situation: None,
            include_pending: false,
        },
    )
    .map_err(|error| error.to_string())?;
    let mut cells = Vec::new();
    for table in [shown.combination(), shown.account()].into_iter().flatten() {
        for (row, line) in table.rows().iter().zip(table.cells()) {
            for (column, cell) in table.columns().iter().zip(line) {
                let mut at: (String, Option<String>, String) = Default::default();
                for (axis, member) in [
                    (slice_ref.axis(), id),
                    (table.row_axis(), row.id()),
                    (table.column_axis(), column.id()),
                ] {
                    match axis {
                        Axis::Account => at.0 = member.to_owned(),
                        Axis::Product => at.1 = Some(member.to_owned()),
                        Axis::Metric => at.2 = member.to_owned(),
                    }
                }
                cells.push((at, cell.clone()));
            }
        }
    }
    Ok(cells)
}

#[test]
fn a_front_cell_shows_what_the_table_of_its_slice_shows_and_nothing_when_that_is_blank() {
    for slice_ref in slices() {
        let front = model(&CubeView::Front(slice_ref.clone())).unwrap();
        let table = table_cells(&slice_ref).unwrap();

        assert_eq!(front.cells().len(), table.len(), "{slice_ref:?}");
        for cell in front.cells() {
            let at = (
                cell.account().to_owned(),
                cell.product().map(str::to_owned),
                cell.metric().to_owned(),
            );
            let shown = table
                .iter()
                .find(|(place, _)| *place == at)
                .map(|(_, shown)| shown);
            let expected = shown.filter(|shown| !shown.value().text().is_empty());
            assert_eq!(cell.label(), expected, "{slice_ref:?} {at:?}");
        }
    }
}

/// The text and footnote numbers of the `tax` front's cell of `account` and
/// `product`.
fn tax_label(account: &str, product: &str) -> Result<Option<(String, Vec<usize>)>, String> {
    let front = model(&CubeView::Front(SliceRef::Metric("tax".to_owned())))?;
    let cell = front
        .cells()
        .iter()
        .find(|cell| cell.account() == account && cell.product() == Some(product))
        .ok_or("no cell")?;
    Ok(cell
        .label()
        .map(|label| (label.value().text().to_owned(), label.marks().to_vec())))
}

#[test]
fn a_front_cell_shows_its_value_and_footnote_numbers() {
    assert_eq!(
        tax_label("general", "stock").unwrap(),
        Some(("10%".to_owned(), vec![]))
    );
    assert_eq!(
        tax_label("general", "bond").unwrap(),
        Some(("20%".to_owned(), vec![1]))
    );
    assert_eq!(tax_label("pension", "stock").unwrap(), None);
}

#[test]
fn only_a_front_view_labels_its_cells() {
    let slice_ref = SliceRef::Metric("tax".to_owned());

    assert!(
        model(&CubeView::Slice(slice_ref))
            .unwrap()
            .cells()
            .iter()
            .all(|cell| cell.label().is_none())
    );
}
