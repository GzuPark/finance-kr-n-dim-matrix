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

mod shapes {
    use matrix_render::axes::{
        Corner, Lit, Shapes, Vertex, bars, edges, frame, glow, joint, rod, shapes,
    };
    use matrix_render::camera::Bounds;
    use matrix_render::palette::AxesLook;

    const INK: [f32; 3] = [0.9, 0.8, 0.7];
    const LOOK: AxesLook = AxesLook {
        frame: 0.08,
        near: 0.7,
        far: 0.35,
    };

    fn bounds() -> Bounds {
        super::bounds()
    }

    fn sub(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
        [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
    }

    fn dot(a: [f32; 3], b: [f32; 3]) -> f32 {
        a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
    }

    fn cross(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
        [
            a[1] * b[2] - a[2] * b[1],
            a[2] * b[0] - a[0] * b[2],
            a[0] * b[1] - a[1] * b[0],
        ]
    }

    /// How far along `[from, to]` the point nearest `at` is, from 0 to 1.
    fn along([from, to]: [[f32; 3]; 2], at: [f32; 3]) -> f32 {
        let line = sub(to, from);
        (dot(sub(at, from), line) / dot(line, line)).clamp(0.0, 1.0)
    }

    fn nearest(line: [[f32; 3]; 2], at: [f32; 3]) -> [f32; 3] {
        let t = along(line, at);
        let [from, to] = line;
        let mut point = from;
        for ((point, from), to) in point.iter_mut().zip(from).zip(to) {
            *point = from + (to - from) * t;
        }
        point
    }

    fn distance(a: [f32; 3], b: [f32; 3]) -> f32 {
        let d = sub(a, b);
        dot(d, d).sqrt()
    }

    /// The direction a triangle faces when its points go anticlockwise.
    fn facing(a: [f32; 3], b: [f32; 3], c: [f32; 3]) -> [f32; 3] {
        cross(sub(b, a), sub(c, a))
    }

    fn centre(a: [f32; 3], b: [f32; 3], c: [f32; 3]) -> [f32; 3] {
        let mut middle = a;
        for ((middle, b), c) in middle.iter_mut().zip(b).zip(c) {
            *middle = (*middle + b + c) / 3.0;
        }
        middle
    }

    fn linear(c: f32) -> f32 {
        if c <= 0.04045 {
            c / 12.92
        } else {
            ((c + 0.055) / 1.055).powf(2.4)
        }
    }

    #[test]
    fn the_frame_is_tubes_0_011_round_every_edge_in_the_ink_at_the_theme_s_opacity() {
        let bounds = bounds();
        let edges = edges(&bounds);
        let tubes = frame(&bounds, INK, LOOK.frame);

        assert_eq!(tubes.len() % 3, 0);
        for Vertex { at, color } in &tubes {
            let round = edges
                .iter()
                .any(|&edge| (distance(*at, nearest(edge, *at)) - 0.011).abs() < 1e-5);
            assert!(round, "{at:?} is not 0.011 off an edge");
            assert_eq!(*color, [0.9, 0.8, 0.7, 0.08]);
        }
        for edge in edges {
            let round = tubes
                .iter()
                .filter(|vertex| distance(vertex.at, nearest(edge, vertex.at)) < 0.012)
                .count();
            assert!(round >= 12, "{edge:?} has {round} points round it");
        }
    }

    #[test]
    fn each_side_of_a_frame_tube_faces_away_from_its_edge() {
        let bounds = bounds();
        let edges = edges(&bounds);
        for side in frame(&bounds, INK, LOOK.frame).chunks(3) {
            let [a, b, c] = [side[0].at, side[1].at, side[2].at];
            let middle = centre(a, b, c);
            // The middle of a side is nearer its own edge than any other.
            let edge = edges
                .iter()
                .copied()
                .min_by(|x, y| {
                    distance(middle, nearest(*x, middle))
                        .total_cmp(&distance(middle, nearest(*y, middle)))
                })
                .unwrap();
            let out = sub(middle, nearest(edge, middle));
            assert!(dot(facing(a, b, c), out) > 0.0, "{a:?} {b:?} {c:?}");
        }
    }

    fn line() -> [[f32; 3]; 2] {
        bars(
            &bounds(),
            Corner {
                high: [false, true, true],
            },
        )[1]
    }

    #[test]
    fn a_bar_is_a_rod_0_03_round_its_line_with_round_ends() {
        let line = line();
        let length = distance(line[0], line[1]);
        let rod = rod(line, INK, LOOK);

        let mut reach = (f32::MAX, f32::MIN);
        for Lit { at, normal, .. } in &rod {
            let closest = nearest(line, *at);
            assert!((distance(*at, closest) - 0.03).abs() < 1e-5, "{at:?}");
            let out = sub(*at, closest).map(|c| c / 0.03);
            assert!(distance(*normal, out) < 1e-4, "{normal:?} against {out:?}");
            let past = dot(sub(*at, line[0]), sub(line[1], line[0])) / length;
            reach = (reach.0.min(past), reach.1.max(past));
        }
        assert!((reach.0 + 0.03).abs() < 1e-4, "{reach:?}");
        assert!((reach.1 - length - 0.03).abs() < 1e-4, "{reach:?}");
    }

    #[test]
    fn a_bar_fades_from_near_at_the_corner_to_far_at_its_end() {
        let line = line();
        for Lit { at, color, .. } in rod(line, INK, LOOK) {
            let t = along(line, at);
            let alpha = 0.7 + (0.35 - 0.7) * t;
            assert_eq!(color[..3], INK);
            assert!((color[3] - alpha).abs() < 1e-5, "{at:?} {color:?}");
        }
    }

    #[test]
    fn a_bar_faces_out_all_round() {
        for side in rod(line(), INK, LOOK).chunks(3) {
            let facing = facing(side[0].at, side[1].at, side[2].at);
            if dot(facing, facing) < 1e-12 {
                continue;
            }
            assert!(dot(facing, side[0].normal) > 0.0, "{:?}", side[0].at);
        }
    }

    #[test]
    fn the_joint_is_a_ball_0_065_round_the_corner_as_opaque_as_a_bar_there() {
        let at = [1.0, 2.0, 3.0];
        let ball = joint(at, INK, LOOK.near);
        assert!(!ball.is_empty());
        for Lit {
            at: point,
            normal,
            color,
        } in &ball
        {
            assert!((distance(*point, at) - 0.065).abs() < 1e-5, "{point:?}");
            let out = sub(*point, at).map(|c| c / 0.065);
            assert!(distance(*normal, out) < 1e-4);
            assert_eq!(*color, [0.9, 0.8, 0.7, 0.7]);
        }
        for side in ball.chunks(3) {
            let facing = facing(side[0].at, side[1].at, side[2].at);
            if dot(facing, facing) < 1e-12 {
                continue;
            }
            assert!(dot(facing, side[0].normal) > 0.0);
        }
    }

    #[test]
    fn the_glow_is_a_disc_0_42_across_facing_the_camera() {
        let at = [1.0, 2.0, 3.0];
        let (right, up) = ([0.6, 0.0, -0.8], [0.0, 1.0, 0.0]);
        let toward = cross(right, up);
        let disc = glow(at, right, up, INK);
        let widest = disc
            .iter()
            .map(|vertex| distance(vertex.at, at))
            .fold(0.0, f32::max);

        assert!((widest - 0.21).abs() < 1e-5, "{widest}");
        for vertex in &disc {
            assert!(dot(sub(vertex.at, at), toward).abs() < 1e-5);
        }
    }

    #[test]
    fn the_glow_fades_from_half_the_ink_s_linear_value_to_nothing_at_its_rim() {
        let at = [1.0, 2.0, 3.0];
        let glow = linear_ink();
        for Vertex { at: point, color } in glow_of(at) {
            let t = distance(point, at) / 0.21;
            let shown: Vec<f32> = color[..3].iter().map(|c| c * color[3]).collect();
            for (channel, ink) in shown.iter().zip(glow) {
                let expected = ink * 0.5 * (1.0 - t).powi(2);
                assert!((channel - expected).abs() < 1e-5, "{t}: {shown:?}");
            }
            assert!((color[3] - 0.5 * (1.0 - t)).abs() < 1e-5, "{t}: {color:?}");
        }
    }

    fn linear_ink() -> [f32; 3] {
        INK.map(linear)
    }

    fn glow_of(at: [f32; 3]) -> Vec<Vertex> {
        glow(at, [1.0, 0.0, 0.0], [0.0, 1.0, 0.0], INK)
    }

    #[test]
    fn the_kept_shapes_are_the_tubes_the_three_bars_and_the_ball_at_the_corner() {
        let bounds = bounds();
        let corner = Corner {
            high: [false, true, true],
        };
        let lines = bars(&bounds, corner);
        let meet = lines[0][0];

        assert_eq!(
            shapes(&bounds, corner, INK, LOOK),
            Shapes {
                tubes: frame(&bounds, INK, LOOK.frame),
                rods: lines
                    .into_iter()
                    .flat_map(|line| rod(line, INK, LOOK))
                    .collect(),
                ball: joint(meet, INK, LOOK.near),
                meet,
            }
        );
    }
}
