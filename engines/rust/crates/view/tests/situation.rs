use matrix_view::Situation;

#[test]
fn the_selectable_situations_are_listed() {
    let ids: Vec<&str> = Situation::selectable()
        .iter()
        .map(|situation| situation.id())
        .collect();

    assert_eq!(ids, ["pension_over_threshold_separate"]);
}

#[test]
fn a_selectable_situation_is_read_from_its_id() {
    let situation = Situation::parse("pension_over_threshold_separate").map(Situation::id);

    assert_eq!(situation, Ok("pension_over_threshold_separate"));
}

#[test]
fn a_situation_of_the_data_that_a_screen_cannot_offer_is_invalid() {
    let error = Situation::parse("non_annuity_withdrawal").unwrap_err();

    assert_eq!(error.situation(), "non_annuity_withdrawal");
}

#[test]
fn an_unknown_situation_is_invalid() {
    let error = Situation::parse("pension").unwrap_err();

    assert_eq!(
        error.to_string(),
        "situation \"pension\" is not a selectable situation"
    );
}
