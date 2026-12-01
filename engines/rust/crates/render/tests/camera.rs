use matrix_render::camera::{Bounds, Camera, bounds};
use matrix_render::instances::Block;
use matrix_view::Tone;

/// The view and projection where the camera starts.
fn fit(aspect: f32, bounds: &Bounds) -> [f32; 16] {
    Camera::start(aspect, bounds).matrix(aspect, bounds)
}

const WIDE: f32 = 2.0;
const SQUARE: f32 = 1.0;
const TALL: f32 = 0.5;

/// Where `point` lands on screen, as normalized device coordinates.
fn screen(matrix: [f32; 16], point: [f32; 3]) -> [f32; 3] {
    let [x, y, z] = point;
    let m = |i: usize| matrix.get(i).copied().unwrap_or(f32::NAN);
    let row = |r: usize| m(r) * x + m(4 + r) * y + m(8 + r) * z + m(12 + r);
    let w = row(3);
    assert!(w > 0.0, "{point:?} is behind the camera");
    [row(0) / w, row(1) / w, row(2) / w]
}

fn corners(bounds: &Bounds) -> Vec<[f32; 3]> {
    (0..8)
        .map(|corner| {
            let mut point = [0.0; 3];
            let ends = bounds.low.into_iter().zip(bounds.high);
            for (axis, (slot, (low, high))) in point.iter_mut().zip(ends).enumerate() {
                *slot = if corner >> axis & 1 == 0 { low } else { high };
            }
            point
        })
        .collect()
}

/// A cube of 6 × 8 × 15 cells, one wide flat box, one tall thin box, and a
/// box away from the origin, as a slice pulled out of the cube is.
fn boxes() -> [Bounds; 4] {
    [
        Bounds {
            low: [-3.1, -4.1, -7.6],
            high: [3.1, 4.1, 7.6],
        },
        Bounds {
            low: [-9.0, -0.5, -2.0],
            high: [9.0, 0.5, 2.0],
        },
        Bounds {
            low: [-0.5, -8.0, -0.5],
            high: [0.5, 8.0, 0.5],
        },
        Bounds {
            low: [-6.0, -4.1, -7.6],
            high: [-4.0, 4.1, 7.6],
        },
    ]
}

#[test]
fn every_corner_of_the_bounds_is_on_a_wide_a_square_and_a_tall_screen() {
    for bounds in boxes() {
        for aspect in [WIDE, SQUARE, TALL] {
            let matrix = fit(aspect, &bounds);
            for corner in corners(&bounds) {
                let landed = screen(matrix, corner);
                assert!(
                    landed.iter().all(|c| (-1.0..=1.0).contains(c)),
                    "aspect {aspect}: {corner:?} of {bounds:?} lands at {landed:?}"
                );
            }
        }
    }
}

#[test]
fn the_bounds_fill_the_screen_on_one_side() {
    for bounds in boxes() {
        for aspect in [WIDE, SQUARE, TALL] {
            let matrix = fit(aspect, &bounds);
            let reach = corners(&bounds)
                .into_iter()
                .map(|corner| {
                    let [x, y, _] = screen(matrix, corner);
                    x.abs().max(y.abs())
                })
                .fold(0.0, f32::max);
            assert!(reach >= 0.85, "aspect {aspect}: {bounds:?} reaches {reach}");
        }
    }
}

#[test]
fn the_middle_of_the_bounds_is_the_middle_of_the_screen() {
    for bounds in boxes() {
        let middle = std::array::from_fn(|axis| (bounds.low[axis] + bounds.high[axis]) / 2.0);
        let [x, y, _] = screen(fit(SQUARE, &bounds), middle);

        assert!(x.abs() < 1e-4 && y.abs() < 1e-4, "{bounds:?}: {x} {y}");
    }
}

#[test]
fn up_in_the_cube_is_up_on_the_screen() {
    let [bounds, ..] = boxes();
    let matrix = fit(SQUARE, &bounds);
    let [_, high, _] = screen(matrix, [0.0, 1.0, 0.0]);
    let [_, low, _] = screen(matrix, [0.0, -1.0, 0.0]);

    assert!(high > low, "{high} {low}");
}

#[test]
fn a_canvas_without_width_or_height_still_gets_a_finite_view() {
    let [bounds, ..] = boxes();
    for aspect in [0.0, -1.0, f32::NAN, f32::INFINITY] {
        let matrix = fit(aspect, &bounds);

        assert!(
            matrix.iter().all(|c| c.is_finite()),
            "aspect {aspect}: {matrix:?}"
        );
    }
}

#[test]
fn the_bounds_around_blocks_hold_the_whole_cell_of_each() {
    let block = |at| Block {
        at,
        tone: Tone::Value,
    };

    assert_eq!(
        Bounds::around(&[block([1.0, -2.0, 0.0]), block([-1.0, 0.0, 3.0])]),
        Some(Bounds {
            low: [-1.5, -2.5, -0.5],
            high: [1.5, 0.5, 3.5],
        })
    );
}

fn value(at: [f32; 3]) -> Block {
    Block {
        at,
        tone: Tone::Value,
    }
}

#[test]
fn the_fitted_bounds_hold_the_frame_and_blocks_pulled_out_of_it() {
    let frame = Bounds {
        low: [-2.0, -2.0, -2.0],
        high: [2.0, 2.0, 2.0],
    };

    assert_eq!(
        bounds(
            Some(frame),
            &[value([-4.0, 0.0, 0.0]), value([0.0, -3.0, 1.0])]
        ),
        Bounds {
            low: [-4.5, -3.5, -2.0],
            high: [2.0, 2.0, 2.0],
        }
    );
}

#[test]
fn the_fitted_bounds_without_a_frame_are_around_the_blocks() {
    assert_eq!(
        bounds(None, &[value([1.0, 0.0, 0.0])]),
        Bounds {
            low: [0.5, -0.5, -0.5],
            high: [1.5, 0.5, 0.5],
        }
    );
}

#[test]
fn the_fitted_bounds_of_nothing_are_one_cell_at_the_origin() {
    assert_eq!(
        bounds(None, &[]),
        Bounds {
            low: [-0.5; 3],
            high: [0.5; 3],
        }
    );
}

#[test]
fn no_blocks_have_no_bounds() {
    assert_eq!(Bounds::around(&[]), None);
}
