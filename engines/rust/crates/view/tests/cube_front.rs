mod support;

use matrix_query::{GridSlice, Matrix};
use matrix_view::{
    Axis, CubeModel, CubeQuery, CubeView, Look, MarkedCell, SliceQuery, SliceRef, cube, slice,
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
/// `general` and `bond` and that of `pension` and `bond` have a footnote
/// each. `limit`, asked per account, has a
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
        on("tax_a004", "pension", "bond", "tax", rate("0.3")),
        on(
            "tax_a005",
            "pension",
            "bond",
            "tax",
            json!({ "type": "amount", "amount": 1_000_000, "currency": "KRW" }),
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
            selection: None,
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
/// height of its cells, all in twentieths of a cell.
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
        (
            [-50, -45, -10],
            [-50, 20, 10],
            [-1, 0, 0],
            [0, 1, 0],
            40,
            85
        )
    );
}

#[test]
fn a_product_front_is_seen_from_above_with_the_back_at_the_top() {
    assert_eq!(
        focus_of(SliceRef::Product("bond".to_owned())).unwrap(),
        ([-10, 60, -10], [10, 60, 10], [0, 1, 0], [0, 0, -1], 40, 40)
    );
}

#[test]
fn a_metric_front_is_seen_from_the_front() {
    assert_eq!(
        focus_of(SliceRef::Metric("tax".to_owned())).unwrap(),
        ([-10, -20, 50], [10, 20, 50], [0, 0, 1], [0, 1, 0], 40, 60)
    );
}

#[test]
fn an_account_metric_front_is_seen_from_the_front() {
    assert_eq!(
        focus_of(SliceRef::Metric("limit".to_owned())).unwrap(),
        ([-10, -45, 40], [10, -45, 40], [0, 0, 1], [0, 1, 0], 40, 20)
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
    assert_eq!(
        tax_label("pension", "bond").unwrap(),
        Some(("30%".to_owned(), vec![2]))
    );
    assert_eq!(tax_label("pension", "stock").unwrap(), None);
}

#[test]
fn only_a_front_view_labels_its_cells() {
    for view in [
        CubeView::Full,
        CubeView::Slice(SliceRef::Metric("tax".to_owned())),
    ] {
        assert!(
            model(&view)
                .unwrap()
                .cells()
                .iter()
                .all(|cell| cell.label().is_none()),
            "{view:?}"
        );
    }
}

/// A header as the tests read it: axis, ID, name, place, and the direction
/// its text grows.
type Named = (Axis, String, String, [i32; 3], [i32; 3]);

fn headers_of(slice_ref: SliceRef) -> Result<Vec<Named>, String> {
    let front = model(&CubeView::Front(slice_ref))?;
    Ok(front
        .headers()
        .iter()
        .map(|header| {
            (
                header.axis(),
                header.id().to_owned(),
                header.name().to_owned(),
                header.at(),
                header.away(),
            )
        })
        .collect())
}

fn named(axis: Axis, id: &str, name: &str, at: [i32; 3], away: [i32; 3]) -> Named {
    (axis, id.to_owned(), name.to_owned(), at, away)
}

#[test]
fn an_account_front_names_products_on_the_left_metrics_on_top_and_its_account_metrics_below() {
    assert_eq!(
        headers_of(SliceRef::Account("general".to_owned())).unwrap(),
        [
            named(Axis::Product, "stock", "주식", [-50, 20, -30], [0, 0, -1]),
            named(Axis::Product, "bond", "채권", [-50, 0, -30], [0, 0, -1]),
            named(Axis::Product, "fund", "펀드", [-50, -20, -30], [0, 0, -1]),
            named(Axis::Metric, "tax", "세금", [-50, 40, -10], [0, 1, 0]),
            named(Axis::Metric, "fee", "수수료", [-50, 40, 10], [0, 1, 0]),
            named(Axis::Metric, "limit", "한도", [-50, -65, 0], [0, -1, 0]),
        ]
    );
}

#[test]
fn an_account_metric_that_shows_nothing_in_an_account_front_has_no_name() {
    let headers = headers_of(SliceRef::Account("pension".to_owned())).unwrap();

    assert!(headers.iter().all(|header| header.1 != "limit"));
}

#[test]
fn a_product_front_names_metrics_on_the_left_and_accounts_on_top() {
    assert_eq!(
        headers_of(SliceRef::Product("bond".to_owned())).unwrap(),
        [
            named(Axis::Metric, "tax", "세금", [-30, 60, -10], [-1, 0, 0]),
            named(Axis::Metric, "fee", "수수료", [-30, 60, 10], [-1, 0, 0]),
            named(Axis::Account, "general", "일반", [-10, 60, -30], [0, 0, -1]),
            named(Axis::Account, "pension", "연금", [10, 60, -30], [0, 0, -1]),
        ]
    );
}

#[test]
fn a_metric_front_names_products_on_the_left_and_accounts_on_top() {
    assert_eq!(
        headers_of(SliceRef::Metric("tax".to_owned())).unwrap(),
        [
            named(Axis::Product, "stock", "주식", [-30, 20, 50], [-1, 0, 0]),
            named(Axis::Product, "bond", "채권", [-30, 0, 50], [-1, 0, 0]),
            named(Axis::Product, "fund", "펀드", [-30, -20, 50], [-1, 0, 0]),
            named(Axis::Account, "general", "일반", [-10, 40, 50], [0, 1, 0]),
            named(Axis::Account, "pension", "연금", [10, 40, 50], [0, 1, 0]),
        ]
    );
}

#[test]
fn an_account_metric_front_names_only_the_accounts_on_top() {
    assert_eq!(
        headers_of(SliceRef::Metric("limit".to_owned())).unwrap(),
        [
            named(Axis::Account, "general", "일반", [-10, -25, 40], [0, 1, 0]),
            named(Axis::Account, "pension", "연금", [10, -25, 40], [0, 1, 0]),
        ]
    );
}

#[test]
fn only_a_front_view_has_headers() {
    let slice_ref = SliceRef::Account("general".to_owned());

    assert!(model(&CubeView::Full).unwrap().headers().is_empty());
    assert!(
        model(&CubeView::Slice(slice_ref))
            .unwrap()
            .headers()
            .is_empty()
    );
}

/// The cells of the cube part of a front, read on the screen row by row
/// from the top and left to right in each row, by the IDs that are not
/// fixed.
fn read_on_screen(slice_ref: SliceRef) -> Result<Vec<(String, String)>, String> {
    let front = model(&CubeView::Front(slice_ref.clone()))?;
    let focus = front.focus().ok_or("no focus")?;
    let dot = |a: [i32; 3], b: [i32; 3]| a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    let [ux, uy, uz] = focus.up();
    let [tx, ty, tz] = focus.toward();
    let right = [uy * tz - uz * ty, uz * tx - ux * tz, ux * ty - uy * tx];
    let mut cells: Vec<_> = front
        .cells()
        .iter()
        .filter(|cell| cell.product().is_some())
        .collect();
    cells.sort_by_key(|cell| (-dot(cell.at(), focus.up()), dot(cell.at(), right)));
    Ok(cells
        .into_iter()
        .map(|cell| {
            let ids = [cell.account(), cell.product().unwrap_or(""), cell.metric()];
            let mut free = ids.into_iter().filter(|id| *id != slice_ref.id());
            let first = free.next().unwrap_or_default().to_owned();
            (first, free.next().unwrap_or_default().to_owned())
        })
        .collect())
}

fn pairs(rows: &[&str], columns: &[&str], row_first: bool) -> Vec<(String, String)> {
    let mut pairs = Vec::new();
    for row in rows {
        for column in columns {
            let (a, b) = if row_first {
                (row, column)
            } else {
                (column, row)
            };
            pairs.push(((*a).to_owned(), (*b).to_owned()));
        }
    }
    pairs
}

const PRODUCTS: [&str; 3] = ["stock", "bond", "fund"];
const METRICS: [&str; 2] = ["tax", "fee"];

#[test]
fn an_account_front_reads_products_down_and_metrics_across() {
    assert_eq!(
        read_on_screen(SliceRef::Account("general".to_owned())).unwrap(),
        pairs(&PRODUCTS, &METRICS, true)
    );
}

#[test]
fn a_product_front_reads_metrics_down_and_accounts_across() {
    assert_eq!(
        read_on_screen(SliceRef::Product("bond".to_owned())).unwrap(),
        pairs(&METRICS, &BOTH, false)
    );
}

#[test]
fn a_metric_front_reads_products_down_and_accounts_across() {
    assert_eq!(
        read_on_screen(SliceRef::Metric("tax".to_owned())).unwrap(),
        pairs(&PRODUCTS, &BOTH, false)
    );
}

#[test]
fn a_front_cell_without_a_block_still_shows_its_text() {
    let matrix =
        support::matrix(&[rule("tax_a001", json!({ "state": "not_applicable" }))]).unwrap();
    let view = CubeView::Front(SliceRef::Metric("tax".to_owned()));
    let front = cube(
        &matrix,
        &CubeQuery {
            date: "2026-01-01",
            accounts: Some(&BOTH),
            view: &view,
            selection: None,
            include_pending: false,
        },
    )
    .unwrap();
    let cell = front
        .cells()
        .iter()
        .find(|cell| cell.account() == "general" && cell.product() == Some("stock"))
        .unwrap();

    assert_eq!(cell.look(), Look::Empty);
    assert_eq!(cell.label().map(|label| label.value().text()), Some("—"));
}

/// The renderer's camera has no roll: seen from the side, its up is the
/// vertical. RUST_ENGINE.md "정면 보기의 시점과 회전 잠금".
#[test]
fn a_front_seen_from_the_side_has_the_vertical_as_its_up() {
    for slice in slices() {
        let (_, _, toward, up, _, _) = focus_of(slice.clone()).unwrap();
        let [_, upward, _] = toward;
        if upward == 0 {
            assert_eq!(up, [0, 1, 0], "{slice:?}");
        }
    }
}
