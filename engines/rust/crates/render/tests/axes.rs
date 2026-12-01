use matrix_render::axes::{Corner, bars, choose_corner, edges};
use matrix_render::camera::Bounds;

fn bounds() -> Bounds {
    Bounds {
        low: [-3.0, -4.0, -8.0],
        high: [3.0, 4.0, 8.0],
    }
}

fn unit(v: [f32; 3]) -> [f32; 3] {
    let length = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt();
    v.map(|c| c / length)
}

/// Where `corner` is on `bounds`.
fn place(bounds: &Bounds, corner: Corner) -> [f32; 3] {
    let mut at = [0.0; 3];
    let ends = corner.high.into_iter().zip(bounds.low).zip(bounds.high);
    for (slot, ((high, low), up)) in at.iter_mut().zip(ends) {
        *slot = if high { up } else { low };
    }
    at
}

fn every_corner() -> Vec<Corner> {
    (0..8)
        .map(|bits: u8| Corner {
            high: [0, 1, 2].map(|axis| bits >> axis & 1 == 1),
        })
        .collect()
}

#[test]
fn the_frame_has_twelve_edges_each_along_one_axis_the_length_of_the_box() {
    let bounds = bounds();
    let edges = edges(&bounds);

    assert_eq!(edges.len(), 12);
    for [from, to] in edges {
        let changed: Vec<usize> = (0..3).filter(|&axis| from[axis] != to[axis]).collect();
        assert_eq!(changed.len(), 1, "{from:?} to {to:?}");
        let axis = changed[0];
        assert_eq!(
            (to[axis] - from[axis]).abs(),
            bounds.high[axis] - bounds.low[axis]
        );
    }
}

#[test]
fn every_corner_of_the_frame_meets_three_edges() {
    let bounds = bounds();
    let edges = edges(&bounds);
    for corner in every_corner() {
        let at = place(&bounds, corner);
        let meeting = edges
            .iter()
            .filter(|[from, to]| *from == at || *to == at)
            .count();
        assert_eq!(meeting, 3, "{corner:?}");
    }
}

#[test]
fn the_bars_run_from_the_corner_along_the_account_product_and_metric_axes_in_turn() {
    let bounds = bounds();
    let corner = Corner {
        high: [false, true, true],
    };

    let bars = bars(&bounds, corner);

    let at = place(&bounds, corner);
    for (axis, [from, to]) in bars.into_iter().enumerate() {
        assert_eq!(from, at, "bar {axis} starts at the corner");
        let mut other = at;
        other[axis] = if corner.high[axis] {
            bounds.low[axis]
        } else {
            bounds.high[axis]
        };
        assert_eq!(to, other, "bar {axis} ends across the frame");
    }
}

#[test]
fn from_each_of_eight_directions_the_corner_towards_the_camera_is_chosen() {
    for corner in every_corner() {
        let toward = unit(corner.high.map(|high| if high { 1.0 } else { -1.0 }));
        let right = unit([toward[2], 0.0, -toward[0]]);

        assert_eq!(choose_corner(toward, right, None), corner);
    }
}

#[test]
fn of_two_corners_equally_near_the_one_on_the_left_of_the_screen_is_chosen() {
    // From in front and above, the two top front corners are equally near.
    let from_front = choose_corner(unit([0.0, 0.5, 1.0]), [1.0, 0.0, 0.0], None);
    let from_behind = choose_corner(unit([0.0, 0.5, -1.0]), [-1.0, 0.0, 0.0], None);

    assert_eq!(
        from_front,
        Corner {
            high: [false, true, true]
        }
    );
    assert_eq!(
        from_behind,
        Corner {
            high: [true, true, false]
        }
    );
}

#[test]
fn a_small_turn_past_the_tie_keeps_the_corner() {
    let chosen = choose_corner(unit([0.0, 0.5, 1.0]), [1.0, 0.0, 0.0], None);
    let toward = unit([0.15, 0.5, 1.0]);
    let right = unit([toward[2], 0.0, -toward[0]]);

    assert_ne!(
        choose_corner(toward, right, None),
        chosen,
        "afresh, the other corner is nearer"
    );
    assert_eq!(choose_corner(toward, right, Some(chosen)), chosen);
}

#[test]
fn a_turn_well_past_the_tie_moves_the_corner_at_once() {
    let chosen = choose_corner(unit([0.0, 0.5, 1.0]), [1.0, 0.0, 0.0], None);
    let toward = unit([0.6, 0.5, 1.0]);
    let right = unit([toward[2], 0.0, -toward[0]]);

    assert_eq!(
        choose_corner(toward, right, Some(chosen)),
        Corner {
            high: [true, true, true]
        }
    );
}
