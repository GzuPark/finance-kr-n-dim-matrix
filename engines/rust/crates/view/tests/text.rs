use matrix_query::Decimal;
use matrix_view::percent_text;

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
