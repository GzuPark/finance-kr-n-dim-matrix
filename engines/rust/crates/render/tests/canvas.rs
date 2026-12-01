use matrix_render::canvas::{MAX_PIXEL_RATIO, drawing_size};

#[test]
fn the_drawing_is_the_css_size_times_the_pixel_ratio() {
    assert_eq!(drawing_size([300.0, 150.0], None, 1.0), Some([300, 150]));
    assert_eq!(drawing_size([300.0, 150.0], None, 1.5), Some([450, 225]));
}

#[test]
fn a_pixel_ratio_above_the_limit_draws_at_the_limit() {
    let at_limit = drawing_size([300.0, 150.0], None, MAX_PIXEL_RATIO);

    assert_eq!(
        drawing_size([300.0, 150.0], None, MAX_PIXEL_RATIO * 2.0),
        at_limit
    );
}

#[test]
fn a_fraction_of_a_pixel_rounds_to_the_nearest() {
    assert_eq!(drawing_size([100.4, 100.6], None, 1.0), Some([100, 101]));
}

#[test]
fn a_canvas_without_width_or_height_has_no_drawing() {
    assert_eq!(drawing_size([0.0, 150.0], None, 1.0), None);
    assert_eq!(drawing_size([300.0, 0.0], None, 1.0), None);
}

#[test]
fn a_pixel_ratio_that_is_not_a_finite_positive_number_counts_as_one() {
    for ratio in [0.0, -2.0, f64::NAN, f64::INFINITY] {
        assert_eq!(
            drawing_size([300.0, 150.0], None, ratio),
            Some([300, 150]),
            "{ratio}"
        );
    }
}

#[test]
fn the_device_pixel_size_is_drawn_at_as_it_is_within_the_limit() {
    assert_eq!(
        drawing_size([783.5, 490.0], Some([1567.0, 980.0]), 2.0),
        Some([1567, 980])
    );
}

#[test]
fn above_the_limit_the_device_pixel_size_gives_way_to_the_limit() {
    assert_eq!(
        drawing_size([300.0, 150.0], Some([900.0, 450.0]), 3.0),
        Some([600, 300])
    );
}
