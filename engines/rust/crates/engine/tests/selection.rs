mod support;

use matrix_engine::{Engine, Outcome};
use matrix_view::{CellRef, CubeView, SliceError, SliceRef};
use support::{DATE, matrix};

fn cell(account: &str, product: &str, metric: &str) -> CellRef {
    CellRef {
        account: account.to_owned(),
        product: Some(product.to_owned()),
        metric: metric.to_owned(),
    }
}

fn engine() -> Result<Engine, String> {
    Engine::new(matrix()?, DATE).map_err(|error| error.to_string())
}

/// The coordinates of every cell the engine's model marks selected.
fn marked(engine: &Engine) -> Vec<CellRef> {
    engine
        .model()
        .cells()
        .iter()
        .filter(|shown| shown.selected())
        .map(|shown| CellRef {
            account: shown.account().to_owned(),
            product: shown.product().map(str::to_owned),
            metric: shown.metric().to_owned(),
        })
        .collect()
}

#[test]
fn a_new_engine_has_no_selection() {
    let engine = engine().unwrap();

    assert_eq!(engine.state().selection(), None);
    assert!(marked(&engine).is_empty());
}

#[test]
fn selecting_a_cell_is_changed() {
    let mut engine = engine().unwrap();

    let outcome = engine
        .select(Some(cell("general", "stock", "tax")))
        .unwrap();

    assert_eq!(outcome, Outcome::Changed);
}

#[test]
fn selecting_a_cell_keeps_it_in_the_state_and_marks_it() {
    let mut engine = engine().unwrap();
    let pick = cell("pension", "bond", "tax");

    engine.select(Some(pick.clone())).unwrap();

    assert_eq!(engine.state().selection(), Some(&pick));
    assert_eq!(marked(&engine), [pick]);
}

#[test]
fn an_empty_cell_can_be_selected() {
    let mut engine = engine().unwrap();
    let pick = cell("general", "bond", "tax");

    engine.select(Some(pick.clone())).unwrap();

    assert_eq!(marked(&engine), [pick]);
}

#[test]
fn selecting_the_same_cell_again_is_unchanged() {
    let mut engine = engine().unwrap();
    engine
        .select(Some(cell("general", "stock", "tax")))
        .unwrap();

    let outcome = engine
        .select(Some(cell("general", "stock", "tax")))
        .unwrap();

    assert_eq!(outcome, Outcome::Unchanged);
}

#[test]
fn clearing_the_selection_is_changed_and_marks_nothing() {
    let mut engine = engine().unwrap();
    engine
        .select(Some(cell("general", "stock", "tax")))
        .unwrap();

    let outcome = engine.select(None).unwrap();

    assert_eq!(outcome, Outcome::Changed);
    assert_eq!(engine.state().selection(), None);
    assert!(marked(&engine).is_empty());
}

#[test]
fn clearing_no_selection_is_unchanged() {
    let mut engine = engine().unwrap();

    assert_eq!(engine.select(None).unwrap(), Outcome::Unchanged);
}

#[test]
fn a_cell_of_an_account_not_put_in_is_an_error_and_changes_nothing() {
    let mut engine = engine().unwrap();
    engine
        .select(Some(cell("general", "stock", "tax")))
        .unwrap();
    let before = (engine.state().clone(), engine.model().clone());

    let error = engine
        .select(Some(cell("isa", "stock", "tax")))
        .unwrap_err();

    assert!(matches!(error, SliceError::NotSelectable(_)));
    assert_eq!((engine.state().clone(), engine.model().clone()), before);
}

#[test]
fn a_dimmed_cell_is_an_error_and_changes_nothing() {
    let mut engine = engine().unwrap();
    engine
        .set_view(CubeView::Slice(SliceRef::Account("general".to_owned())))
        .unwrap();
    let before = (engine.state().clone(), engine.model().clone());

    let error = engine
        .select(Some(cell("pension", "bond", "tax")))
        .unwrap_err();

    assert!(matches!(error, SliceError::NotSelectable(_)));
    assert_eq!((engine.state().clone(), engine.model().clone()), before);
}

#[test]
fn taking_out_the_account_of_the_selection_clears_it_in_the_same_change() {
    let mut engine = engine().unwrap();
    engine.select(Some(cell("pension", "bond", "tax"))).unwrap();

    let outcome = engine.set_accounts(&["general"]).unwrap();

    assert_eq!(outcome, Outcome::Changed);
    assert_eq!(engine.state().accounts(), ["general"]);
    assert_eq!(engine.state().selection(), None);
}

#[test]
fn other_accounts_keep_a_selection_still_in_the_cube() {
    let mut engine = engine().unwrap();
    let pick = cell("general", "stock", "tax");
    engine.select(Some(pick.clone())).unwrap();

    engine.set_accounts(&["general", "isa"]).unwrap();

    assert_eq!(engine.state().selection(), Some(&pick));
    assert_eq!(marked(&engine), [pick]);
}

#[test]
fn a_view_that_dims_the_selection_clears_it_in_the_same_change() {
    let mut engine = engine().unwrap();
    engine.select(Some(cell("pension", "bond", "tax"))).unwrap();
    let view = CubeView::Front(SliceRef::Account("general".to_owned()));

    let outcome = engine.set_view(view.clone()).unwrap();

    assert_eq!(outcome, Outcome::Changed);
    assert_eq!(*engine.state().view(), view);
    assert_eq!(engine.state().selection(), None);
}

#[test]
fn a_view_that_keeps_the_selection_keeps_it() {
    let mut engine = engine().unwrap();
    let pick = cell("general", "stock", "tax");
    engine.select(Some(pick.clone())).unwrap();

    engine
        .set_view(CubeView::Slice(SliceRef::Product("stock".to_owned())))
        .unwrap();
    engine.back().unwrap();

    assert_eq!(engine.state().selection(), Some(&pick));
    assert_eq!(marked(&engine), [pick]);
}

#[test]
fn a_view_the_cube_lacks_keeps_the_selection_and_changes_nothing() {
    let mut engine = engine().unwrap();
    engine
        .select(Some(cell("general", "stock", "tax")))
        .unwrap();
    let before = (engine.state().clone(), engine.model().clone());

    let error = engine
        .set_view(CubeView::Slice(SliceRef::Account("isa".to_owned())))
        .unwrap_err();

    assert!(matches!(error, SliceError::NotInCube { .. }));
    assert_eq!((engine.state().clone(), engine.model().clone()), before);
}
