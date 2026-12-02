mod support;

use matrix_engine::{Engine, HoverPoint};
use matrix_query::CellQuery;
use matrix_view::{CellRef, cell_value};
use support::{DATE, matrix};

fn point(account: &str, product: Option<&str>, metric: &str) -> HoverPoint {
    HoverPoint {
        cell: CellRef {
            account: account.to_owned(),
            product: product.map(str::to_owned),
            metric: metric.to_owned(),
        },
        x: 12.5,
        y: 40.0,
    }
}

#[test]
fn a_hover_names_the_account_product_and_metric_of_its_cell() {
    let engine = Engine::new(matrix().unwrap(), DATE).unwrap();

    let hover = engine
        .hover(&point("general", Some("stock"), "tax"))
        .unwrap();

    assert_eq!(
        (hover.account.id.as_str(), hover.account.name.as_str()),
        ("general", "일반")
    );
    let product = hover
        .product
        .as_ref()
        .map(|named| (named.id.as_str(), named.name.as_str()));
    assert_eq!(product, Some(("stock", "주식")));
    assert_eq!(
        (hover.metric.id.as_str(), hover.metric.name.as_str()),
        ("tax", "세금")
    );
}

#[test]
fn a_hover_gives_the_one_value_of_its_cell_as_the_table_writes_it() {
    let matrix = matrix().unwrap();
    let engine = Engine::new(matrix.clone(), DATE).unwrap();
    let query = CellQuery {
        date: DATE,
        account: "general",
        product: Some("stock"),
        metric: "tax",
        include_pending: false,
        include_unverified: false,
    };
    let table = cell_value(&matrix, &query, None).unwrap();

    let hover = engine
        .hover(&point("general", Some("stock"), "tax"))
        .unwrap();

    assert!(!hover.text.is_empty());
    assert_eq!(hover.text, table.text());
}

#[test]
fn a_hover_keeps_where_the_pointer_is() {
    let engine = Engine::new(matrix().unwrap(), DATE).unwrap();

    let hover = engine
        .hover(&point("general", Some("stock"), "tax"))
        .unwrap();

    assert_eq!((hover.x, hover.y), (12.5, 40.0));
}
