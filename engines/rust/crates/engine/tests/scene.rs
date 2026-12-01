mod support;

use std::cell::RefCell;
use std::rc::Rc;

use matrix_engine::{Engine, Scene, SceneInput};
use matrix_view::{CubeView, SliceRef};
use support::{DATE, matrix};

/// The accounts of every picture a scene was given, in order.
type Pictures = Rc<RefCell<Vec<Vec<String>>>>;

/// A scene that writes down the accounts of every picture it is given.
struct Recorder(Pictures);

impl Scene for Recorder {
    fn apply(&mut self, input: SceneInput<'_>) {
        self.0.borrow_mut().push(input.model.accounts().to_vec());
    }

    fn reset_camera(&mut self) {
        self.0.borrow_mut().push(vec![RESET.to_owned()]);
    }
}

/// What the recorder writes down when the camera is reset.
const RESET: &str = "reset camera";

/// An engine with a recording scene attached, and what the scene got.
fn attached() -> Result<(Engine, Pictures), String> {
    let mut engine = Engine::new(matrix()?, DATE).map_err(|error| error.to_string())?;
    let pictures = Rc::new(RefCell::new(Vec::new()));
    engine.attach(Box::new(Recorder(Rc::clone(&pictures))));
    Ok((engine, pictures))
}

#[test]
fn an_attached_scene_draws_the_cube_at_once() {
    let (_, pictures) = attached().unwrap();

    assert_eq!(*pictures.borrow(), [["general", "pension"]]);
}

#[test]
fn a_change_draws_the_new_cube() {
    let (mut engine, pictures) = attached().unwrap();

    engine.set_accounts(&["isa"]).unwrap();

    assert_eq!(
        *pictures.borrow(),
        [vec!["general", "pension"], vec!["isa"]]
    );
}

#[test]
fn an_unchanged_change_draws_nothing() {
    let (mut engine, pictures) = attached().unwrap();

    engine.set_accounts(&["general", "pension"]).unwrap();

    assert_eq!(pictures.borrow().len(), 1);
}

#[test]
fn a_failed_change_draws_nothing() {
    let (mut engine, pictures) = attached().unwrap();

    assert!(engine.set_accounts(&["nowhere"]).is_err());

    assert_eq!(pictures.borrow().len(), 1);
}

#[test]
fn a_scene_attached_later_takes_over_the_drawing() {
    let (mut engine, first) = attached().unwrap();
    let second = Rc::new(RefCell::new(Vec::new()));

    engine.attach(Box::new(Recorder(Rc::clone(&second))));
    engine.set_accounts(&["isa"]).unwrap();

    assert_eq!(first.borrow().len(), 1);
    assert_eq!(*second.borrow(), [vec!["general", "pension"], vec!["isa"]]);
}

#[test]
fn a_change_of_view_draws_the_new_cube() {
    let (mut engine, pictures) = attached().unwrap();

    engine
        .set_view(CubeView::Slice(SliceRef::Account("pension".to_owned())))
        .unwrap();

    assert_eq!(pictures.borrow().len(), 2);
}

#[test]
fn taking_out_the_account_of_the_slice_draws_once() {
    let (mut engine, pictures) = attached().unwrap();
    engine
        .set_view(CubeView::Slice(SliceRef::Account("pension".to_owned())))
        .unwrap();

    engine.set_accounts(&["general"]).unwrap();

    assert_eq!(pictures.borrow().len(), 3);
}

#[test]
fn taking_out_the_account_of_the_selection_draws_once() {
    let (mut engine, pictures) = attached().unwrap();
    engine
        .select(Some(matrix_view::CellRef {
            account: "pension".to_owned(),
            product: Some("bond".to_owned()),
            metric: "tax".to_owned(),
        }))
        .unwrap();

    engine.set_accounts(&["general"]).unwrap();

    assert_eq!(pictures.borrow().len(), 3);
}

#[test]
fn a_detached_scene_draws_no_more() {
    let (mut engine, pictures) = attached().unwrap();

    engine.detach();
    engine.set_accounts(&["isa"]).unwrap();

    assert_eq!(pictures.borrow().len(), 1);
}

#[test]
fn detaching_again_does_nothing_more() {
    let (mut engine, pictures) = attached().unwrap();

    engine.detach();
    engine.detach();

    assert_eq!(pictures.borrow().len(), 1);
}

/// A scene that notes when it is dropped, as a real one frees the GPU then.
struct Dropped(Rc<RefCell<bool>>);

impl Scene for Dropped {
    fn apply(&mut self, _: SceneInput<'_>) {}

    fn reset_camera(&mut self) {}
}

impl Drop for Dropped {
    fn drop(&mut self) {
        *self.0.borrow_mut() = true;
    }
}

#[test]
fn detaching_drops_the_scene() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    let dropped = Rc::new(RefCell::new(false));
    engine.attach(Box::new(Dropped(Rc::clone(&dropped))));

    engine.detach();

    assert!(*dropped.borrow());
}

#[test]
fn attaching_again_drops_the_scene_before() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    let dropped = Rc::new(RefCell::new(false));
    engine.attach(Box::new(Dropped(Rc::clone(&dropped))));

    engine.attach(Box::new(Dropped(Rc::new(RefCell::new(false)))));

    assert!(*dropped.borrow());
}

#[test]
fn resetting_the_camera_tells_the_scene_and_draws_nothing_new() {
    let (mut engine, pictures) = attached().unwrap();

    engine.reset_camera();

    assert_eq!(
        *pictures.borrow(),
        [vec!["general", "pension"], vec![RESET]]
    );
}

#[test]
fn resetting_the_camera_of_an_engine_not_attached_does_nothing() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    let before = engine.state().clone();

    engine.reset_camera();

    assert_eq!(*engine.state(), before);
}

/// A scene that writes down whether each picture it is given rotates.
struct Spins(Rc<RefCell<Vec<bool>>>);

impl Scene for Spins {
    fn apply(&mut self, input: SceneInput<'_>) {
        self.0.borrow_mut().push(input.auto_rotate);
    }

    fn reset_camera(&mut self) {}
}

#[test]
fn turning_auto_rotate_on_and_off_tells_the_scene() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    let spins = Rc::new(RefCell::new(Vec::new()));
    engine.attach(Box::new(Spins(Rc::clone(&spins))));

    engine.set_auto_rotate(true);
    engine.set_auto_rotate(false);

    assert_eq!(*spins.borrow(), [false, true, false]);
}

#[test]
fn auto_rotate_turned_on_before_attaching_is_in_the_first_picture() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    let spins = Rc::new(RefCell::new(Vec::new()));
    engine.set_auto_rotate(true);

    engine.attach(Box::new(Spins(Rc::clone(&spins))));

    assert_eq!(*spins.borrow(), [true]);
}

/// A scene that writes down whether each picture it is given locks the
/// head-on view.
struct Locks(Rc<RefCell<Vec<bool>>>);

impl Scene for Locks {
    fn apply(&mut self, input: SceneInput<'_>) {
        self.0.borrow_mut().push(input.front_locked);
    }

    fn reset_camera(&mut self) {}
}

#[test]
fn locking_and_unlocking_the_head_on_view_tells_the_scene() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    let locks = Rc::new(RefCell::new(Vec::new()));
    engine.attach(Box::new(Locks(Rc::clone(&locks))));

    engine.set_front_locked(false);
    engine.set_front_locked(true);

    assert_eq!(*locks.borrow(), [true, false, true]);
}

#[test]
fn a_lock_set_before_attaching_is_in_the_first_picture() {
    let mut engine = Engine::new(matrix().unwrap(), DATE).unwrap();
    let locks = Rc::new(RefCell::new(Vec::new()));
    engine.set_front_locked(false);

    engine.attach(Box::new(Locks(Rc::clone(&locks))));

    assert_eq!(*locks.borrow(), [false]);
}
