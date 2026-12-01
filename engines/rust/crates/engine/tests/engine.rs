mod support;

use matrix_engine::{Engine, Outcome};
use matrix_view::{CubeModel, CubeQuery, CubeView, SliceRef, cube};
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
            selection: None,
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

#[test]
fn putting_in_other_accounts_is_changed() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();

    let outcome = engine.set_accounts(&["general", "isa"]).unwrap();

    assert_eq!(outcome, Outcome::Changed);
}

#[test]
fn putting_in_other_accounts_changes_the_state() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();

    engine.set_accounts(&["general", "isa"]).unwrap();

    assert_eq!(engine.state().accounts(), ["general", "isa"]);
}

#[test]
fn putting_in_other_accounts_shows_their_cube() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();

    engine.set_accounts(&["general", "isa"]).unwrap();

    assert_eq!(*engine.model(), whole_cube(&["general", "isa"]).unwrap());
}

#[test]
fn the_accounts_put_in_are_kept_in_taxonomy_order_once_each() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();

    engine.set_accounts(&["isa", "general", "isa"]).unwrap();

    assert_eq!(engine.state().accounts(), ["general", "isa"]);
}

#[test]
fn putting_in_the_same_accounts_is_unchanged() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();

    let outcome = engine.set_accounts(&["pension", "general"]).unwrap();

    assert_eq!(outcome, Outcome::Unchanged);
}

#[test]
fn an_account_the_taxonomy_lacks_is_an_error_and_changes_nothing() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    let before = (engine.state().clone(), engine.model().clone());

    assert!(engine.set_accounts(&["general", "nowhere"]).is_err());
    assert_eq!((engine.state().clone(), engine.model().clone()), before);
}

#[test]
fn taking_out_every_account_leaves_an_empty_cube() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();

    let outcome = engine.set_accounts(&[]).unwrap();

    assert_eq!(outcome, Outcome::Changed);
    assert!(engine.state().accounts().is_empty());
    assert!(engine.model().cells().is_empty());
}

#[test]
fn a_new_engine_does_not_rotate_by_itself() {
    let engine = Engine::new(matrix().unwrap(), DATE).unwrap();

    assert!(!engine.state().auto_rotate());
}

#[test]
fn turning_auto_rotate_on_is_changed_and_kept_in_the_state() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();

    assert_eq!(engine.set_auto_rotate(true), Outcome::Changed);
    assert!(engine.state().auto_rotate());
}

#[test]
fn turning_auto_rotate_to_what_it_is_is_unchanged() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();

    assert_eq!(engine.set_auto_rotate(false), Outcome::Unchanged);
}

#[test]
fn a_new_engine_locks_turning_the_head_on_view() {
    let engine = Engine::new(matrix().unwrap(), DATE).unwrap();

    assert!(engine.state().front_locked());
}

#[test]
fn unlocking_the_head_on_view_is_changed_and_kept_in_the_state() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();

    assert_eq!(engine.set_front_locked(false), Outcome::Changed);
    assert!(!engine.state().front_locked());
    assert_eq!(engine.set_front_locked(false), Outcome::Unchanged);
}

#[test]
fn the_lock_stays_as_it_is_through_changes_of_view() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    engine.set_front_locked(false);
    let slice = SliceRef::Account("pension".to_owned());

    engine.set_view(CubeView::Front(slice)).unwrap();
    engine.back().unwrap();
    engine.back().unwrap();

    assert!(!engine.state().front_locked());
}
