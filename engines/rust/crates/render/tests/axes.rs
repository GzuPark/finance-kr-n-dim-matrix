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

use matrix_render::axes::{BAR_HALF_WIDTH, strokes};

const INK: [f32; 3] = [0.9, 0.92, 0.95];

fn drawn() -> (Bounds, Corner, matrix_render::axes::Strokes) {
    let bounds = bounds();
    let toward = unit([0.6, 0.5, 1.0]);
    let corner = choose_corner(toward, unit([toward[2], 0.0, -toward[0]]), None);
    (bounds, corner, strokes(&bounds, corner, toward, INK))
}

/// How far `point` is from the line through `line`.
fn off_line(point: [f32; 3], [from, to]: [[f32; 3]; 2]) -> f32 {
    let sub = |a: [f32; 3], b: [f32; 3]| [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    let along = unit(sub(to, from));
    let rel = sub(point, from);
    let t = rel[0] * along[0] + rel[1] * along[1] + rel[2] * along[2];
    let off = sub(rel, along.map(|c| c * t));
    (off[0] * off[0] + off[1] * off[1] + off[2] * off[2]).sqrt()
}

#[test]
fn the_frame_is_its_twelve_edges_drawn_faintly_in_the_ink() {
    let (bounds, _, strokes) = drawn();

    let ends: Vec<[f32; 3]> = edges(&bounds).into_iter().flatten().collect();
    let drawn: Vec<[f32; 3]> = strokes.frame.iter().map(|vertex| vertex.at).collect();
    assert_eq!(drawn, ends);
    for vertex in &strokes.frame {
        assert_eq!(vertex.color[..3], INK);
        assert!(vertex.color[3] < 0.5, "faint: {}", vertex.color[3]);
    }
}

#[test]
fn each_bar_is_a_band_along_its_edge_as_wide_as_the_bar() {
    let (bounds, corner, strokes) = drawn();

    assert_eq!(strokes.bars.len(), 3 * 6);
    for (bar, band) in bars(&bounds, corner)
        .into_iter()
        .zip(strokes.bars.chunks(6))
    {
        for vertex in band {
            assert!(
                (off_line(vertex.at, bar) - BAR_HALF_WIDTH).abs() < 1e-4,
                "{:?}",
                vertex.at
            );
        }
    }
}

#[test]
fn a_bar_is_brighter_than_the_frame_at_the_corner_and_fades_away_from_it() {
    let (bounds, corner, strokes) = drawn();
    let frame = strokes.frame[0].color[3];

    for (bar, band) in bars(&bounds, corner)
        .into_iter()
        .zip(strokes.bars.chunks(6))
    {
        let [at, _] = bar;
        let alpha_near = |near: bool| {
            band.iter()
                .filter(|vertex| {
                    let d: f32 = (0..3)
                        .map(|i| (vertex.at[i] - at[i]).powi(2))
                        .sum::<f32>()
                        .sqrt();
                    (d < 1.0) == near
                })
                .map(|vertex| vertex.color[3])
                .fold(f32::NAN, f32::max)
        };
        assert!(
            alpha_near(true) > frame,
            "brighter than the frame at the corner"
        );
        assert!(
            alpha_near(false) < alpha_near(true),
            "fades away from the corner"
        );
        assert!(band.iter().all(|vertex| vertex.color[..3] == INK));
    }
}

/// How many of the bars at `corner` run along an edge of a face turned
/// toward the camera, and so are not behind the blocks. The rule the
/// TypeScript engine chooses by; the score and the hysteresis keep to it.
fn bars_in_sight(corner: Corner, toward: [f32; 3]) -> usize {
    let facing: Vec<bool> = corner
        .high
        .into_iter()
        .zip(toward)
        .map(|(high, along)| if high { along } else { -along } > 0.02)
        .collect();
    (0..3)
        .filter(|&bar| {
            facing
                .iter()
                .enumerate()
                .any(|(face, &faces)| face != bar && faces)
        })
        .count()
}

#[test]
fn the_chosen_corner_has_at_least_two_bars_in_sight_from_every_side() {
    let mut previous = None;
    for step in 0..720 {
        let azimuth = step as f32 * std::f32::consts::TAU / 720.0;
        for polar in [0.1_f32, 0.8, 1.5, 2.3, 3.0] {
            let toward = [
                polar.sin() * azimuth.sin(),
                polar.cos(),
                polar.sin() * azimuth.cos(),
            ];
            let right = unit([toward[2], 0.0, -toward[0]]);
            let corner = choose_corner(toward, right, previous);
            assert!(
                bars_in_sight(corner, toward) >= 2,
                "{corner:?} from {toward:?}, after {previous:?}"
            );
            previous = Some(corner);
        }
    }
}

#[test]
fn where_the_camera_starts_the_corner_is_the_same_whatever_corner_came_before() {
    let camera = matrix_render::camera::Camera::start(1.0, &bounds());
    let (toward, right) = (camera.toward(), camera.right());
    let fresh = choose_corner(toward, right, None);

    for previous in every_corner() {
        assert_eq!(
            choose_corner(toward, right, Some(previous)),
            fresh,
            "after {previous:?}"
        );
    }
}
