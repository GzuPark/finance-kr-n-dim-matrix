use matrix_render::gesture::{Change, Gesture, WheelUnit, can_turn, wheel_zoom};

/// The factor of a zoom, or NaN for anything else, which no assertion on
/// a number passes.
fn zoom(change: Option<Change>) -> f32 {
    match change {
        Some(Change::Zoom(factor)) => factor,
        _ => f32::NAN,
    }
}

#[test]
fn one_pointer_moving_turns_by_its_movement() {
    let mut gesture = Gesture::default();
    gesture.pressed(1, [10.0, 10.0]);

    assert_eq!(
        gesture.moved(1, [25.0, 5.0], true),
        Some(Change::Turn([15.0, -5.0]))
    );
    assert_eq!(
        gesture.moved(1, [26.0, 5.0], true),
        Some(Change::Turn([1.0, 0.0]))
    );
}

#[test]
fn two_pointers_spreading_apart_zoom_in_by_how_far_they_spread() {
    let mut gesture = Gesture::default();
    gesture.pressed(1, [0.0, 0.0]);
    gesture.pressed(2, [100.0, 0.0]);

    assert!((zoom(gesture.moved(2, [200.0, 0.0], true)) - 0.5).abs() < 1e-6);
    assert!((zoom(gesture.moved(1, [100.0, 0.0], true)) - 2.0).abs() < 1e-6);
}

#[test]
fn a_third_pointer_is_left_out() {
    let mut gesture = Gesture::default();
    gesture.pressed(1, [0.0, 0.0]);
    gesture.pressed(2, [100.0, 0.0]);
    gesture.pressed(3, [50.0, 50.0]);

    assert_eq!(gesture.moved(3, [60.0, 60.0], true), None);
    assert!((zoom(gesture.moved(2, [50.0, 0.0], true)) - 2.0).abs() < 1e-6);
}

#[test]
fn the_pointer_left_after_a_pinch_turns_from_where_it_is() {
    let mut gesture = Gesture::default();
    gesture.pressed(1, [0.0, 0.0]);
    gesture.pressed(2, [100.0, 0.0]);
    gesture.moved(2, [200.0, 0.0], true);

    gesture.released(1);

    assert_eq!(
        gesture.moved(2, [210.0, 0.0], true),
        Some(Change::Turn([10.0, 0.0]))
    );
}

#[test]
fn a_pointer_never_pressed_or_already_released_changes_nothing() {
    let mut gesture = Gesture::default();
    gesture.pressed(1, [0.0, 0.0]);
    gesture.released(1);

    assert_eq!(gesture.moved(1, [10.0, 0.0], true), None);
    assert_eq!(gesture.moved(7, [10.0, 0.0], true), None);
}

#[test]
fn two_pointers_on_one_spot_zoom_nothing() {
    let mut gesture = Gesture::default();
    gesture.pressed(1, [0.0, 0.0]);
    gesture.pressed(2, [0.0, 0.0]);

    assert_eq!(gesture.moved(2, [10.0, 0.0], true), None);
}

#[test]
fn scrolling_down_zooms_out_and_scrolling_up_zooms_in() {
    assert!(wheel_zoom(100.0, WheelUnit::Pixel, 400.0).unwrap() > 1.0);
    assert!(wheel_zoom(-100.0, WheelUnit::Pixel, 400.0).unwrap() < 1.0);
}

#[test]
fn two_notches_of_the_wheel_zoom_as_much_as_one_notch_twice() {
    let once = wheel_zoom(100.0, WheelUnit::Pixel, 400.0).unwrap();

    assert!((wheel_zoom(200.0, WheelUnit::Pixel, 400.0).unwrap() - once * once).abs() < 1e-5);
}

#[test]
fn a_line_of_the_wheel_is_16_pixels_and_a_page_is_the_canvas_height() {
    let pixel = |pixels| wheel_zoom(pixels, WheelUnit::Pixel, 400.0).unwrap();

    assert!((wheel_zoom(3.0, WheelUnit::Line, 400.0).unwrap() - pixel(48.0)).abs() < 1e-6);
    assert!((wheel_zoom(1.0, WheelUnit::Page, 400.0).unwrap() - pixel(400.0)).abs() < 1e-6);
}

#[test]
fn pressing_a_pointer_again_starts_from_where_it_is_pressed() {
    let mut gesture = Gesture::default();
    gesture.pressed(1, [0.0, 0.0]);
    gesture.moved(1, [10.0, 0.0], true);

    gesture.pressed(1, [100.0, 0.0]);

    assert_eq!(
        gesture.moved(1, [105.0, 0.0], true),
        Some(Change::Turn([5.0, 0.0]))
    );
}

#[test]
fn a_pointer_moving_with_its_button_up_is_let_go() {
    let mut gesture = Gesture::default();
    gesture.pressed(1, [0.0, 0.0]);

    assert_eq!(gesture.moved(1, [10.0, 0.0], false), None);
    assert_eq!(gesture.moved(1, [20.0, 0.0], true), None);
}

#[test]
fn a_wheel_turned_only_sideways_zooms_nothing() {
    assert_eq!(wheel_zoom(0.0, WheelUnit::Pixel, 400.0), None);
}

#[test]
fn a_pressed_pointer_is_held_until_it_goes_up() {
    let mut gesture = Gesture::default();
    assert!(!gesture.holding());

    gesture.pressed(1, [0.0, 0.0]);
    assert!(gesture.holding());

    gesture.released(1);
    assert!(!gesture.holding());
}

#[test]
fn a_drag_turns_the_cube_unless_the_head_on_view_is_locked() {
    assert!(can_turn(false, true), "the whole cube or a slice, locked");
    assert!(
        can_turn(false, false),
        "the whole cube or a slice, unlocked"
    );
    assert!(!can_turn(true, true), "head on, locked");
    assert!(can_turn(true, false), "head on, unlocked");
}
