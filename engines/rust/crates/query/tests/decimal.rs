use matrix_query::Decimal;

#[test]
fn a_rate_written_as_the_schema_writes_it_is_read() {
    for text in ["0", "7", "120", "0.5", "3.25", "0.000000000000001"] {
        assert!(Decimal::parse(text).is_some(), "{text}");
    }
}

#[test]
fn text_the_schema_does_not_allow_is_not_read() {
    for text in [
        "", ".5", "5.", "05", "0.50", "-1", "+1", "1e3", "1.2.3", " 1", "１",
    ] {
        assert!(Decimal::parse(text).is_none(), "{text}");
    }
}

#[test]
fn a_read_rate_equals_only_the_same_value() {
    let read = |text| Decimal::parse(text).unwrap();

    assert_eq!(read("3.25"), read("3.25"));
    assert_ne!(read("3.25"), read("3.2"));
    assert_ne!(read("3.25"), read("325"));
    assert_ne!(read("0.000000000000001"), read("0"));
}

#[test]
fn adding_keeps_every_place_of_both_rates() {
    let read = |text| Decimal::parse(text).unwrap();
    let add = |a, b| read(a).checked_add(read(b)).unwrap();

    assert_eq!(add("0.1", "0.25"), read("0.35"));
    assert_eq!(add("12", "0.000000000000001"), read("12.000000000000001"));
    assert_eq!(add("0.5", "0.5"), read("1"));
}

#[test]
fn multiplying_keeps_every_place_of_the_product() {
    let read = |text| Decimal::parse(text).unwrap();
    let mul = |a, b| read(a).checked_mul(read(b)).unwrap();
    let tiny = mul("0.000000000000001", "0.000000000000003");

    assert_eq!(mul("0.5", "0.2"), read("0.1"));
    assert_eq!(mul("1.1", "0.3"), read("0.33"));
    assert_ne!(tiny, read("0"));
    assert_eq!(
        tiny.checked_add(read("1")).unwrap(),
        read("1.000000000000000000000000000003")
    );
}

#[test]
fn a_sum_or_product_too_large_to_hold_is_none_instead_of_wrapping() {
    let read = |text: &str| Decimal::parse(text).unwrap();
    let max = read(&u128::MAX.to_string());
    let tiny = read(&format!("0.{}1", "0".repeat(38)));

    assert_eq!(max.checked_add(read("1")), None);
    assert_eq!(max.checked_mul(read("2")), None);
    assert_eq!(read("1").checked_add(tiny), None);
}

#[test]
fn zero_held_with_many_places_equals_zero() {
    let read = |text: &str| Decimal::parse(text).unwrap();
    let tiny = read(&format!("0.{}1", "0".repeat(39)));
    let zero_with_80_places = read("0")
        .checked_mul(tiny)
        .and_then(|zero| zero.checked_mul(tiny))
        .unwrap();

    assert_eq!(zero_with_80_places, read("0"));
    assert_ne!(zero_with_80_places, read("1"));
}

#[test]
fn decimals_are_ordered_by_value_whatever_their_places() {
    let read = |text| Decimal::parse(text).unwrap();

    assert!(read("0.06") < read("0.45"));
    assert!(read("0.5") > read("0.123456789"));
    assert!(read("10") > read("9.999"));
    assert_eq!(read("0.5").cmp(&read("0.5")), std::cmp::Ordering::Equal);
}

#[test]
fn decimals_far_apart_in_places_are_ordered_without_overflow() {
    let tiny = Decimal::parse(&format!("0.{}1", "0".repeat(60))).unwrap();
    let large = Decimal::parse(&"9".repeat(38)).unwrap();

    assert!(tiny < large);
    assert!(Decimal::parse("0").unwrap() < tiny);
}
