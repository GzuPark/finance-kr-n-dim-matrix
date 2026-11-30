use matrix_query::Decimal;
use matrix_view::{amount_text, duration_text, percent_range_text, percent_text};

fn percent(rate: &str) -> String {
    Decimal::parse(rate).map_or_else(|| format!("{rate} is not a rate"), percent_text)
}

#[test]
fn a_rate_is_written_as_a_percent_rounded_at_the_fourth_place() {
    assert_eq!(percent("0.123454"), "12.345%");
    assert_eq!(percent("0.123456"), "12.346%");
}

#[test]
fn exactly_half_at_the_fourth_place_rounds_up() {
    assert_eq!(percent("0.123455"), "12.346%");
}

#[test]
fn just_below_half_at_the_fourth_place_rounds_down() {
    assert_eq!(percent("0.12345499999"), "12.345%");
}

#[test]
fn places_below_the_fourth_count_and_are_not_rounded_first() {
    assert_eq!(percent("0.12344500001"), "12.345%");
    assert_eq!(percent("0.1234449999"), "12.344%");
}

#[test]
fn rounding_up_carries_into_the_whole_number() {
    assert_eq!(percent("0.0999995"), "10%");
}

#[test]
fn trailing_zeros_and_a_bare_point_are_not_written() {
    assert_eq!(percent("0.105"), "10.5%");
    assert_eq!(percent("0.1"), "10%");
    assert_eq!(percent("0.0000049"), "0%");
}

#[test]
fn a_whole_rate_is_written_without_a_point() {
    assert_eq!(percent("3"), "300%");
    assert_eq!(percent("0"), "0%");
}

fn range(low: &str, high: &str) -> String {
    match (Decimal::parse(low), Decimal::parse(high)) {
        (Some(low), Some(high)) => percent_range_text(low, high),
        _ => format!("{low} or {high} is not a rate"),
    }
}

#[test]
fn a_range_joins_both_ends_with_a_tilde_and_one_percent_sign() {
    assert_eq!(range("0.1", "0.2345"), "10~23.45%");
}

#[test]
fn a_range_whose_rounded_ends_read_the_same_is_written_as_one_value() {
    assert_eq!(range("0.1234501", "0.1234549"), "12.345%");
    assert_eq!(range("0.3", "0.3"), "30%");
}

#[test]
fn any_decimal_is_written_without_overflow() {
    let read = |text: &str| Decimal::parse(text).unwrap();
    let tiny = read(&format!("0.{}1", "0".repeat(21)));
    let forty_four_places = tiny.checked_mul(tiny).unwrap();

    assert_eq!(
        percent_text(read(&u128::MAX.to_string())),
        format!("{}00%", u128::MAX)
    );
    assert_eq!(percent_text(forty_four_places), "0%");
}

#[test]
fn a_zero_amount_is_zero_won() {
    assert_eq!(amount_text(0), "0원");
}

#[test]
fn an_amount_in_whole_hundred_millions_is_written_in_eok_won() {
    assert_eq!(amount_text(200_000_000), "2억원");
    assert_eq!(amount_text(123_400_000_000), "1,234억원");
}

#[test]
fn an_amount_in_whole_ten_thousands_is_written_in_man_won() {
    assert_eq!(amount_text(150_000_000), "15,000만원");
    assert_eq!(amount_text(20_000), "2만원");
}

#[test]
fn any_other_amount_is_written_in_won_with_commas() {
    assert_eq!(amount_text(1_234_567), "1,234,567원");
    assert_eq!(amount_text(999), "999원");
}

#[test]
fn a_duration_is_written_in_years() {
    assert_eq!(duration_text(5), "5년");
}
