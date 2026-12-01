mod support;

use matrix_engine::{Engine, Outcome};
use matrix_query::GridSlice;
use matrix_view::{
    CubeModel, CubeQuery, CubeView, Situation, Slice, SliceError, SliceQuery, SliceRef, cube,
};
use support::{DATE, matrix};

fn account(id: &str) -> SliceRef {
    SliceRef::Account(id.to_owned())
}

/// The cube of the default accounts on the tests' date, looked at as `view`.
fn cube_of(view: &CubeView) -> Result<CubeModel, String> {
    let matrix = matrix()?;
    cube(
        &matrix,
        &CubeQuery {
            date: DATE,
            accounts: None,
            view,
            selection: None,
            include_pending: false,
        },
    )
    .map_err(|error| error.to_string())
}

#[test]
fn a_new_engine_looks_at_the_whole_cube() {
    let engine = Engine::new(matrix().unwrap(), DATE).unwrap();

    assert_eq!(*engine.state().view(), CubeView::Full);
}

#[test]
fn looking_at_a_slice_is_changed() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();

    let outcome = engine
        .set_view(CubeView::Slice(account("general")))
        .unwrap();

    assert_eq!(outcome, Outcome::Changed);
}

#[test]
fn looking_at_a_slice_keeps_it_in_the_state() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();

    engine
        .set_view(CubeView::Slice(account("general")))
        .unwrap();

    assert_eq!(*engine.state().view(), CubeView::Slice(account("general")));
}

#[test]
fn looking_at_a_slice_shows_the_cube_with_it_pulled_out() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    let view = CubeView::Slice(SliceRef::Product("bond".to_owned()));

    engine.set_view(view.clone()).unwrap();

    assert_eq!(*engine.model(), cube_of(&view).unwrap());
}

#[test]
fn looking_at_a_slice_head_on_shows_its_front() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    let view = CubeView::Front(SliceRef::Metric("tax".to_owned()));

    engine.set_view(view.clone()).unwrap();

    assert_eq!(*engine.model(), cube_of(&view).unwrap());
}

#[test]
fn looking_again_at_the_same_view_is_unchanged() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    engine
        .set_view(CubeView::Front(account("pension")))
        .unwrap();

    let outcome = engine
        .set_view(CubeView::Front(account("pension")))
        .unwrap();

    assert_eq!(outcome, Outcome::Unchanged);
}

#[test]
fn a_slice_the_cube_lacks_is_an_error_and_changes_nothing() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    engine
        .set_view(CubeView::Slice(account("general")))
        .unwrap();
    let before = (engine.state().clone(), engine.model().clone());

    let error = engine
        .set_view(CubeView::Front(account("isa")))
        .unwrap_err();

    assert!(matches!(error, SliceError::NotInCube { .. }));
    assert_eq!((engine.state().clone(), engine.model().clone()), before);
}

#[test]
fn going_back_from_the_front_looks_at_its_slice() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    engine
        .set_view(CubeView::Front(account("pension")))
        .unwrap();

    let outcome = engine.back().unwrap();

    assert_eq!(outcome, Outcome::Changed);
    assert_eq!(*engine.state().view(), CubeView::Slice(account("pension")));
    assert_eq!(
        *engine.model(),
        cube_of(&CubeView::Slice(account("pension"))).unwrap()
    );
}

#[test]
fn going_back_from_a_slice_looks_at_the_whole_cube() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    engine
        .set_view(CubeView::Slice(account("pension")))
        .unwrap();

    let outcome = engine.back().unwrap();

    assert_eq!(outcome, Outcome::Changed);
    assert_eq!(*engine.state().view(), CubeView::Full);
    assert_eq!(*engine.model(), cube_of(&CubeView::Full).unwrap());
}

#[test]
fn going_back_from_the_whole_cube_is_unchanged() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();

    let outcome = engine.back().unwrap();

    assert_eq!(outcome, Outcome::Unchanged);
    assert_eq!(*engine.state().view(), CubeView::Full);
}

/// The cube of `accounts` on the tests' date, looked at as `view`.
fn cube_with(accounts: &[&str], view: &CubeView) -> Result<CubeModel, String> {
    let matrix = matrix()?;
    cube(
        &matrix,
        &CubeQuery {
            date: DATE,
            accounts: Some(accounts),
            view,
            selection: None,
            include_pending: false,
        },
    )
    .map_err(|error| error.to_string())
}

#[test]
fn other_accounts_keep_a_view_the_cube_still_has() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    let view = CubeView::Front(SliceRef::Product("bond".to_owned()));
    engine.set_view(view.clone()).unwrap();

    engine.set_accounts(&["general", "pension", "isa"]).unwrap();

    assert_eq!(*engine.state().view(), view);
    assert_eq!(
        *engine.model(),
        cube_with(&["general", "pension", "isa"], &view).unwrap()
    );
}

#[test]
fn taking_out_the_account_of_the_slice_looks_at_the_whole_cube() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    engine
        .set_view(CubeView::Front(account("pension")))
        .unwrap();

    let outcome = engine.set_accounts(&["general"]).unwrap();

    assert_eq!(outcome, Outcome::Changed);
    assert_eq!(*engine.state().view(), CubeView::Full);
    assert_eq!(
        *engine.model(),
        cube_with(&["general"], &CubeView::Full).unwrap()
    );
}

#[test]
fn a_metric_that_leaves_the_cube_looks_at_the_whole_cube() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    engine
        .set_view(CubeView::Slice(SliceRef::Metric("tax".to_owned())))
        .unwrap();

    engine.set_accounts(&["isa"]).unwrap();

    assert_eq!(*engine.state().view(), CubeView::Full);
    assert_eq!(engine.state().accounts(), ["isa"]);
}

#[test]
fn taking_out_every_account_looks_at_the_whole_cube() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    engine
        .set_view(CubeView::Slice(SliceRef::Product("stock".to_owned())))
        .unwrap();

    engine.set_accounts(&[]).unwrap();

    assert_eq!(*engine.state().view(), CubeView::Full);
    assert!(engine.state().accounts().is_empty());
}

#[test]
fn an_unknown_account_changes_neither_the_accounts_nor_the_view() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    engine
        .set_view(CubeView::Slice(account("general")))
        .unwrap();
    let before = (engine.state().clone(), engine.model().clone());

    assert!(engine.set_accounts(&["pension", "nowhere"]).is_err());
    assert_eq!((engine.state().clone(), engine.model().clone()), before);
}

/// The values of `slice` of the default accounts on the tests' date.
fn values_of(slice: GridSlice<'_>, situation: Option<Situation>) -> Result<Slice, String> {
    let matrix = matrix()?;
    matrix_view::slice(
        &matrix,
        &SliceQuery {
            date: DATE,
            accounts: None,
            slice,
            situation,
            include_pending: false,
        },
    )
    .map_err(|error| error.to_string())
}

#[test]
fn the_whole_cube_has_no_slice_values() {
    let engine = Engine::new(matrix().unwrap(), DATE).unwrap();

    assert_eq!(engine.slice(None).unwrap(), None);
}

#[test]
fn a_slice_gives_its_values() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    engine
        .set_view(CubeView::Slice(account("pension")))
        .unwrap();

    assert_eq!(
        engine.slice(None).unwrap(),
        Some(values_of(GridSlice::Account("pension"), None).unwrap())
    );
}

#[test]
fn the_front_gives_the_values_of_its_slice() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    engine
        .set_view(CubeView::Front(SliceRef::Product("bond".to_owned())))
        .unwrap();

    assert_eq!(
        engine.slice(None).unwrap(),
        Some(values_of(GridSlice::Product("bond"), None).unwrap())
    );
}

#[test]
fn the_slice_values_are_read_in_the_chosen_situation() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    engine
        .set_view(CubeView::Slice(SliceRef::Product("bond".to_owned())))
        .unwrap();
    let chosen = Some(Situation::PensionOverThresholdSeparate);

    let values = engine.slice(chosen).unwrap();

    assert_eq!(
        values,
        Some(values_of(GridSlice::Product("bond"), chosen).unwrap())
    );
    assert_ne!(values, engine.slice(None).unwrap());
}

#[test]
fn the_slice_values_are_of_the_accounts_put_in() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    engine.set_accounts(&["pension"]).unwrap();
    engine
        .set_view(CubeView::Slice(SliceRef::Product("bond".to_owned())))
        .unwrap();

    let values = engine.slice(None).unwrap().unwrap();

    let columns: Vec<&str> = values
        .combination()
        .unwrap()
        .columns()
        .iter()
        .map(|column| column.id())
        .collect();
    assert_eq!(columns, ["pension"]);
}
