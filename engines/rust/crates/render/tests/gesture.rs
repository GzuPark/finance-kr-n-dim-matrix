use matrix_render::gesture::{Change, Drag, Gesture, Press, Taps, WheelUnit, can_turn, wheel_zoom};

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
    gesture.pressed(1, [10.0, 10.0], Drag::Turn);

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
    gesture.pressed(1, [0.0, 0.0], Drag::Turn);
    gesture.pressed(2, [100.0, 0.0], Drag::Turn);

    assert!((zoom(gesture.moved(2, [200.0, 0.0], true)) - 0.5).abs() < 1e-6);
    assert!((zoom(gesture.moved(1, [100.0, 0.0], true)) - 2.0).abs() < 1e-6);
}

#[test]
fn a_third_pointer_is_left_out() {
    let mut gesture = Gesture::default();
    gesture.pressed(1, [0.0, 0.0], Drag::Turn);
    gesture.pressed(2, [100.0, 0.0], Drag::Turn);
    gesture.pressed(3, [50.0, 50.0], Drag::Turn);

    assert_eq!(gesture.moved(3, [60.0, 60.0], true), None);
    assert!((zoom(gesture.moved(2, [50.0, 0.0], true)) - 2.0).abs() < 1e-6);
}

#[test]
fn the_pointer_left_after_a_pinch_turns_from_where_it_is() {
    let mut gesture = Gesture::default();
    gesture.pressed(1, [0.0, 0.0], Drag::Turn);
    gesture.pressed(2, [100.0, 0.0], Drag::Turn);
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
    gesture.pressed(1, [0.0, 0.0], Drag::Turn);
    gesture.released(1);

    assert_eq!(gesture.moved(1, [10.0, 0.0], true), None);
    assert_eq!(gesture.moved(7, [10.0, 0.0], true), None);
}

#[test]
fn two_pointers_on_one_spot_zoom_nothing() {
    let mut gesture = Gesture::default();
    gesture.pressed(1, [0.0, 0.0], Drag::Turn);
    gesture.pressed(2, [0.0, 0.0], Drag::Turn);

    assert_eq!(gesture.moved(2, [10.0, 0.0], true), None);
}

#[test]
fn a_pointer_pressed_to_zoom_moves_the_camera_to_1_over_0_95_of_its_distance_for_100_pixels_down() {
    let mut gesture = Gesture::default();
    gesture.pressed(1, [10.0, 10.0], Drag::Zoom);

    assert!((zoom(gesture.moved(1, [30.0, 110.0], true)) - 1.0 / 0.95).abs() < 1e-6);
    assert!((zoom(gesture.moved(1, [30.0, 10.0], true)) - 0.95).abs() < 1e-6);
}

#[test]
fn a_pointer_pressed_to_zoom_moving_only_sideways_changes_nothing() {
    let mut gesture = Gesture::default();
    gesture.pressed(1, [10.0, 10.0], Drag::Zoom);

    assert_eq!(gesture.moved(1, [60.0, 10.0], true), None);
}

#[test]
fn a_pointer_pressed_again_to_turn_after_a_missed_release_turns() {
    let mut gesture = Gesture::default();
    gesture.pressed(1, [0.0, 0.0], Drag::Zoom);

    gesture.pressed(1, [10.0, 10.0], Drag::Turn);

    assert_eq!(
        gesture.moved(1, [20.0, 10.0], true),
        Some(Change::Turn([10.0, 0.0]))
    );
}

#[test]
fn the_pointer_left_after_a_pinch_drags_as_it_was_pressed_to() {
    let mut gesture = Gesture::default();
    gesture.pressed(1, [0.0, 0.0], Drag::Zoom);
    gesture.pressed(2, [100.0, 0.0], Drag::Turn);
    gesture.released(1);

    assert_eq!(
        gesture.moved(2, [110.0, 0.0], true),
        Some(Change::Turn([10.0, 0.0]))
    );
}

#[test]
fn scrolling_down_zooms_out_and_scrolling_up_zooms_in() {
    assert!(wheel_zoom(100.0, WheelUnit::Pixel, false).unwrap() > 1.0);
    assert!(wheel_zoom(-100.0, WheelUnit::Pixel, false).unwrap() < 1.0);
}

#[test]
fn a_100_pixel_notch_of_the_wheel_moves_the_camera_to_1_over_0_95_of_its_distance() {
    assert!((wheel_zoom(100.0, WheelUnit::Pixel, false).unwrap() - 1.0 / 0.95).abs() < 1e-6);
    assert!((wheel_zoom(-100.0, WheelUnit::Pixel, false).unwrap() - 0.95).abs() < 1e-6);
}

#[test]
fn a_pinch_on_a_trackpad_zooms_as_ten_times_its_scroll() {
    let pinched = wheel_zoom(10.0, WheelUnit::Pixel, true).unwrap();

    assert!((pinched - wheel_zoom(100.0, WheelUnit::Pixel, false).unwrap()).abs() < 1e-6);
}

#[test]
fn two_notches_of_the_wheel_zoom_as_much_as_one_notch_twice() {
    let once = wheel_zoom(100.0, WheelUnit::Pixel, false).unwrap();

    assert!((wheel_zoom(200.0, WheelUnit::Pixel, false).unwrap() - once * once).abs() < 1e-5);
}

#[test]
fn a_line_of_the_wheel_is_16_pixels_and_a_page_is_100_pixels() {
    let pixel = |pixels| wheel_zoom(pixels, WheelUnit::Pixel, false).unwrap();

    assert!((wheel_zoom(3.0, WheelUnit::Line, false).unwrap() - pixel(48.0)).abs() < 1e-6);
    assert!((wheel_zoom(1.0, WheelUnit::Page, false).unwrap() - pixel(100.0)).abs() < 1e-6);
}

#[test]
fn pressing_a_pointer_again_starts_from_where_it_is_pressed() {
    let mut gesture = Gesture::default();
    gesture.pressed(1, [0.0, 0.0], Drag::Turn);
    gesture.moved(1, [10.0, 0.0], true);

    gesture.pressed(1, [100.0, 0.0], Drag::Turn);

    assert_eq!(
        gesture.moved(1, [105.0, 0.0], true),
        Some(Change::Turn([5.0, 0.0]))
    );
}

#[test]
fn a_pointer_moving_with_its_button_up_is_let_go() {
    let mut gesture = Gesture::default();
    gesture.pressed(1, [0.0, 0.0], Drag::Turn);

    assert_eq!(gesture.moved(1, [10.0, 0.0], false), None);
    assert_eq!(gesture.moved(1, [20.0, 0.0], true), None);
}

#[test]
fn a_wheel_turned_only_sideways_zooms_nothing() {
    assert_eq!(wheel_zoom(0.0, WheelUnit::Pixel, false), None);
}

#[test]
fn a_pressed_pointer_is_held_until_it_goes_up() {
    let mut gesture = Gesture::default();
    assert!(!gesture.holding());

    gesture.pressed(1, [0.0, 0.0], Drag::Turn);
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

fn mouse(at: [f32; 2]) -> Press {
    Press {
        pointer: 1,
        finger: false,
        at,
    }
}

fn finger(pointer: i32, at: [f32; 2]) -> Press {
    Press {
        pointer,
        finger: true,
        at,
    }
}

#[test]
fn a_mouse_let_go_where_it_was_pressed_taps_there() {
    let mut taps = Taps::default();
    taps.pressed(mouse([10.0, 10.0]), true);
    taps.moved(mouse([13.0, 12.0]));

    assert_eq!(taps.released(mouse([13.0, 13.0])), Some([13.0, 13.0]));
}

#[test]
fn a_mouse_dragged_past_its_slop_does_not_tap_even_when_let_go_where_it_was_pressed() {
    let mut taps = Taps::default();
    taps.pressed(mouse([10.0, 10.0]), true);
    taps.moved(mouse([15.0, 10.0]));

    assert_eq!(taps.released(mouse([10.0, 10.0])), None);
}

#[test]
fn a_finger_may_move_further_than_a_mouse_and_still_tap() {
    let mut taps = Taps::default();
    taps.pressed(finger(1, [10.0, 10.0]), true);

    assert_eq!(taps.released(finger(1, [18.0, 10.0])), Some([18.0, 10.0]));
}

#[test]
fn a_finger_let_go_ten_pixels_from_where_it_was_pressed_does_not_tap() {
    let mut taps = Taps::default();
    taps.pressed(finger(1, [10.0, 10.0]), true);

    assert_eq!(taps.released(finger(1, [20.0, 10.0])), None);
}

#[test]
fn a_second_finger_makes_the_press_a_pinch_and_not_a_tap() {
    let mut taps = Taps::default();
    taps.pressed(finger(1, [10.0, 10.0]), true);
    taps.pressed(finger(2, [50.0, 10.0]), false);

    assert_eq!(taps.released(finger(2, [50.0, 10.0])), None);
    assert_eq!(taps.released(finger(1, [10.0, 10.0])), None);
}

#[test]
fn a_press_that_was_not_the_first_pointer_down_does_not_tap() {
    let mut taps = Taps::default();
    taps.pressed(mouse([10.0, 10.0]), false);

    assert_eq!(taps.released(mouse([10.0, 10.0])), None);
}

#[test]
fn a_cancelled_press_does_not_tap() {
    let mut taps = Taps::default();
    taps.pressed(mouse([10.0, 10.0]), true);
    taps.cancelled();

    assert_eq!(taps.released(mouse([10.0, 10.0])), None);
}
