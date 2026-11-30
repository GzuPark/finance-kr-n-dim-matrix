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

    assert_eq!(read("0.1") + read("0.25"), read("0.35"));
    assert_eq!(
        read("12") + read("0.000000000000001"),
        read("12.000000000000001")
    );
    assert_eq!(read("0.5") + read("0.5"), read("1"));
}

#[test]
fn multiplying_keeps_every_place_of_the_product() {
    let read = |text| Decimal::parse(text).unwrap();

    assert_eq!(read("0.5") * read("0.2"), read("0.1"));
    assert_eq!(read("1.1") * read("0.3"), read("0.33"));
    assert_ne!(
        read("0.000000000000001") * read("0.000000000000003"),
        read("0")
    );
    assert_eq!(
        read("0.000000000000001") * read("0.000000000000003") + read("1"),
        read("1.000000000000000000000000000003")
    );
}
