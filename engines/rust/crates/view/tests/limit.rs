use matrix_query::Decimal;
use matrix_view::percent_text;

/// The rates of one cell add up to at most 1000 with at most 15 places, so
/// `A × (1 + B)` is largest when A and B each take about half and every rate
/// has all 15 places. Overflow panics in a test build, so writing that value
/// exactly shows the limit keeps CELL_VALUE.md within `u128`.
#[test]
fn the_largest_value_rates_within_the_limit_can_reach_is_written_exactly() {
    let read = |text| Decimal::parse(text).unwrap();
    let a = read("500.000000000000001") + read("0.499999999999999");
    let b = read("499.499999999999999") + read("0.000000000000001");

    let value = a * (read("1") + b);

    assert_eq!(value, read("250500.25"));
    assert_eq!(percent_text(value), "25050025%");
}
