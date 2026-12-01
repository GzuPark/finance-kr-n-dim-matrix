use matrix_render::spin::{MAX_FRAME_SECONDS, Spin, TURN_SECONDS};

/// The turn over `seconds` at `per_second` frames, in radians.
fn turned(seconds: f64, per_second: f64) -> f32 {
    let mut spin = Spin::default();
    let frames = (seconds * per_second).round() as u32;
    (0..=frames)
        .map(|frame| spin.frame(f64::from(frame) * 1000.0 / per_second))
        .sum()
}

#[test]
fn the_same_time_turns_the_same_angle_at_any_frame_rate() {
    let at_60 = turned(2.0, 60.0);

    for per_second in [30.0, 120.0, 144.0] {
        let other = turned(2.0, per_second);
        assert!(
            (other - at_60).abs() < 1e-4,
            "{per_second} frames a second: {other} against {at_60}"
        );
    }
}

#[test]
fn one_turn_takes_the_turn_time() {
    let turn = turned(f64::from(TURN_SECONDS), 60.0);

    assert!((turn - std::f32::consts::TAU).abs() < 1e-3, "{turn}");
}

#[test]
fn the_first_frame_turns_nothing() {
    let mut spin = Spin::default();

    assert_eq!(spin.frame(12_345.0), 0.0);
}

#[test]
fn a_long_gap_between_frames_turns_no_more_than_one_short_frame() {
    let mut hidden = Spin::default();
    hidden.frame(0.0);
    let mut steady = Spin::default();
    steady.frame(0.0);

    assert_eq!(
        hidden.frame(5_000.0),
        steady.frame(MAX_FRAME_SECONDS * 1000.0)
    );
}

#[test]
fn after_stopping_the_next_frame_turns_nothing() {
    let mut spin = Spin::default();
    spin.frame(0.0);
    spin.frame(16.0);

    spin.stop();

    assert_eq!(spin.frame(5_000.0), 0.0);
}

#[test]
fn a_frame_from_before_the_last_turns_nothing() {
    let mut spin = Spin::default();
    spin.frame(100.0);

    assert_eq!(spin.frame(50.0), 0.0);
}
