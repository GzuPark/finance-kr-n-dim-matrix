mod support;

use matrix_engine::Engine;
use matrix_view::{CubeModel, CubeQuery, CubeView, cube};
use support::{DATE, matrix};

/// The whole cube of `accounts` on the tests' date.
fn whole_cube(accounts: &[&str]) -> Result<CubeModel, String> {
    let matrix = matrix()?;
    cube(
        &matrix,
        &CubeQuery {
            date: DATE,
            accounts: Some(accounts),
            view: &CubeView::Full,
            include_pending: false,
        },
    )
    .map_err(|error| error.to_string())
}

#[test]
fn a_new_engine_keeps_the_date_it_was_made_with() {
    let engine = Engine::new(matrix().unwrap(), DATE).unwrap();

    assert_eq!(engine.state().date(), DATE);
}

#[test]
fn a_new_engine_puts_in_the_default_accounts() {
    let engine = Engine::new(matrix().unwrap(), DATE).unwrap();

    assert_eq!(engine.state().accounts(), ["general", "pension"]);
}

#[test]
fn an_engine_cannot_be_made_for_a_date_that_is_not_a_day() {
    assert!(Engine::new(matrix().unwrap(), "2026-02-30").is_err());
}

#[test]
fn the_engine_shows_the_whole_cube_of_its_accounts() {
    let engine = Engine::new(matrix().unwrap(), DATE).unwrap();

    assert_eq!(
        *engine.model(),
        whole_cube(&["general", "pension"]).unwrap()
    );
}
