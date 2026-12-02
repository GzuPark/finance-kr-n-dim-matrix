use matrix_render::camera::{Bounds, Camera, Face, Pose, bounds};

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
fn the_bounds_around_cells_hold_the_faces_of_a_block_in_each_as_the_typescript_engine_fits() {
    assert_eq!(
        Bounds::around(&[[1.0, -2.0, 0.0], [-1.0, 0.0, 3.0]]),
        Some(Bounds {
            low: [-1.4, -2.4, -0.4],
            high: [1.4, 0.4, 3.4],
        })
    );
}

#[test]
fn the_fitted_bounds_hold_the_frame_and_blocks_pulled_out_of_it() {
    let frame = Bounds {
        low: [-2.0, -2.0, -2.0],
        high: [2.0, 2.0, 2.0],
    };

    assert_eq!(
        bounds(Some(frame), &[[-4.0, 0.0, 0.0], [0.0, -3.0, 1.0]]),
        Bounds {
            low: [-4.4, -3.4, -2.0],
            high: [2.0, 2.0, 2.0],
        }
    );
}

#[test]
fn the_fitted_bounds_without_a_frame_are_around_the_blocks() {
    assert_eq!(
        bounds(None, &[[1.0, 0.0, 0.0]]),
        Bounds {
            low: [0.6, -0.4, -0.4],
            high: [1.4, 0.4, 0.4],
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

fn started() -> (Camera, Bounds) {
    let [bounds, ..] = boxes();
    (Camera::start(SQUARE, &bounds), bounds)
}

/// The smallest turn from `from` to `to`, in radians.
fn turn(from: f32, to: f32) -> f32 {
    let tau = std::f32::consts::TAU;
    (to - from + std::f32::consts::PI).rem_euclid(tau) - std::f32::consts::PI
}

#[test]
fn dragging_a_quarter_of_the_canvas_height_turns_the_camera_a_quarter_turn_around_the_cube() {
    let (camera, _) = started();

    let dragged = camera.dragged([100.0, 0.0], 400.0);

    assert!(
        (turn(camera.pose.azimuth, dragged.pose.azimuth).abs() - std::f32::consts::FRAC_PI_2).abs()
            < 1e-4
    );
    assert_eq!(dragged.pose.target, camera.pose.target);
    assert_eq!(dragged.pose.distance, camera.pose.distance);
}

#[test]
fn dragging_down_an_eighth_of_the_canvas_height_lifts_the_camera_an_eighth_turn() {
    let (camera, _) = started();

    let dragged = camera.dragged([0.0, 10.0], 80.0);

    assert!((camera.pose.polar - dragged.pose.polar - std::f32::consts::FRAC_PI_4).abs() < 1e-4);
}

#[test]
fn dragging_right_turns_the_camera_left_so_the_cube_turns_right() {
    let (camera, _) = started();

    let dragged = camera.dragged([40.0, 0.0], 400.0);

    assert!(turn(camera.pose.azimuth, dragged.pose.azimuth) < 0.0);
}

#[test]
fn dragging_down_lifts_the_camera_to_look_down_on_the_cube() {
    let (camera, _) = started();

    let dragged = camera.dragged([0.0, 40.0], 400.0);

    assert!(dragged.pose.polar < camera.pose.polar);
}

#[test]
fn dragging_far_down_stops_where_the_typescript_engine_looks_straight_down() {
    let (camera, _) = started();

    let once = camera.dragged([0.0, 10_000.0], 400.0);
    let again = once.dragged([0.0, 10_000.0], 400.0);

    assert!(
        once.pose.polar > 0.0 && once.pose.polar < 1e-5,
        "{}",
        once.pose.polar
    );
    assert_eq!(again.pose, once.pose);
}

#[test]
fn dragging_far_up_stops_where_the_typescript_engine_looks_straight_up() {
    let (camera, _) = started();
    let pi = std::f32::consts::PI;

    let once = camera.dragged([0.0, -10_000.0], 400.0);
    let again = once.dragged([0.0, -10_000.0], 400.0);

    assert!(
        once.pose.polar < pi && once.pose.polar > pi - 1e-5,
        "{}",
        once.pose.polar
    );
    assert_eq!(again.pose, once.pose);
}

#[test]
fn up_in_the_cube_stays_up_on_the_screen_at_the_end_of_a_drag() {
    let (camera, bounds) = started();
    for dy in [-10_000.0, 10_000.0] {
        let matrix = camera.dragged([0.0, dy], 400.0).matrix(SQUARE, &bounds);
        let target = camera.pose.target;
        let above = [target[0], target[1] + 1.0, target[2]];

        let [_, high, _] = screen(matrix, above);
        let [_, middle, _] = screen(matrix, target);

        assert!(high > middle, "dragged {dy}: {high} {middle}");
    }
}

#[test]
fn a_drag_moves_the_camera() {
    let (camera, _) = started();

    assert!(!camera.moved);
    assert!(camera.dragged([1.0, 0.0], 400.0).moved);
}

#[test]
fn a_drag_on_a_canvas_without_height_turns_nothing() {
    let (camera, _) = started();

    let dragged = camera.dragged([40.0, 40.0], 0.0);

    assert_eq!(dragged.pose, camera.pose);
}

#[test]
fn zooming_scales_the_distance_to_the_cube() {
    let (camera, bounds) = started();

    let zoomed = camera.zoomed(0.8, SQUARE, &bounds, None);

    assert!((zoomed.pose.distance - camera.pose.distance * 0.8).abs() < 1e-4);
    assert_eq!(zoomed.pose.target, camera.pose.target);
    assert_eq!(
        (zoomed.pose.polar, zoomed.pose.azimuth),
        (camera.pose.polar, camera.pose.azimuth)
    );
}

#[test]
fn zooming_in_as_far_as_it_goes_stops_at_half_the_radius_of_the_bounds_as_the_typescript_engine_does()
 {
    // The cube is 6.2 × 8.2 × 15.2: half its diagonal is 9.175, and the
    // TypeScript engine's `limitZoom` comes as close as half that.
    let (camera, bounds) = started();

    let closest = camera.zoomed(1e-6, SQUARE, &bounds, None);

    assert!(
        (closest.pose.distance - 4.587_483).abs() < 1e-3,
        "{}",
        closest.pose.distance
    );
    assert_eq!(
        closest.zoomed(0.5, SQUARE, &bounds, None).pose,
        closest.pose
    );
}

#[test]
fn zooming_in_on_a_small_box_stops_at_half_a_cell() {
    let bounds = Bounds {
        low: [-0.2; 3],
        high: [0.2; 3],
    };
    let camera = Camera::start(SQUARE, &bounds);

    let closest = camera.zoomed(1e-6, SQUARE, &bounds, None);

    assert!(
        (closest.pose.distance - 0.5).abs() < 1e-5,
        "{}",
        closest.pose.distance
    );
}

#[test]
fn a_head_on_view_zooms_between_a_quarter_of_the_face_and_three_times_its_distance() {
    // The metric face is 8 high, so the TypeScript engine's `frontView`
    // radius is 4 and `limitZoom` comes as close as 2.
    let [.., face] = faces();
    let camera = Camera::facing(SQUARE, &face);
    let bounds = Bounds {
        low: [-3.0, -4.0, -7.5],
        high: [3.0, 4.0, 9.5],
    };

    let closest = camera.zoomed(1e-6, SQUARE, &bounds, Some(&face));
    let farthest = camera.zoomed(1e6, SQUARE, &bounds, Some(&face));

    assert!(
        (closest.pose.distance - 2.0).abs() < 1e-4,
        "{}",
        closest.pose.distance
    );
    assert!(
        (farthest.pose.distance - camera.pose.distance * 3.0).abs() < 1e-3,
        "{} {}",
        farthest.pose.distance,
        camera.pose.distance
    );
}

#[test]
fn zooming_out_as_far_as_it_goes_stops_at_three_times_the_fitted_distance() {
    for aspect in [WIDE, TALL] {
        let [bounds, ..] = boxes();
        let camera = Camera::start(aspect, &bounds);

        let farthest = camera.zoomed(1e6, aspect, &bounds, None);

        assert!(
            (farthest.pose.distance - camera.pose.distance * 3.0).abs() < 1e-3,
            "aspect {aspect}: {} {}",
            farthest.pose.distance,
            camera.pose.distance
        );
    }
}

#[test]
fn a_zoom_moves_the_camera() {
    let (camera, bounds) = started();

    assert!(camera.zoomed(0.9, SQUARE, &bounds, None).moved);
}

#[test]
fn a_zoom_by_a_factor_that_is_not_a_finite_positive_number_changes_nothing() {
    let (camera, bounds) = started();
    for factor in [0.0, -1.0, f32::NAN, f32::INFINITY] {
        assert_eq!(
            camera.zoomed(factor, SQUARE, &bounds, None),
            camera,
            "{factor}"
        );
    }
}

#[test]
fn a_new_shape_of_canvas_refits_a_camera_the_viewer_has_not_moved() {
    let (camera, bounds) = started();

    assert_eq!(camera.resized(WIDE, &bounds), Camera::start(WIDE, &bounds));
}

#[test]
fn a_new_shape_of_canvas_keeps_the_view_the_viewer_moved_to() {
    let (camera, bounds) = started();
    let moved = camera
        .dragged([40.0, 20.0], 400.0)
        .zoomed(0.9, SQUARE, &bounds, None);

    assert_eq!(moved.resized(WIDE, &bounds), moved);
}

#[test]
fn new_bounds_refit_the_camera_from_where_it_looks() {
    let [before, after, ..] = boxes();
    let dragged = Camera::start(SQUARE, &before).dragged([40.0, 20.0], 400.0);

    let reframed = dragged.reframed(SQUARE, &before, &after);

    assert_eq!(
        (reframed.pose.polar, reframed.pose.azimuth),
        (dragged.pose.polar, dragged.pose.azimuth)
    );
    assert!(!reframed.moved);
    let matrix = reframed.matrix(SQUARE, &after);
    for corner in corners(&after) {
        let landed = screen(matrix, corner);
        assert!(
            landed.iter().all(|c| (-1.0..=1.0).contains(c)),
            "{corner:?} at {landed:?}"
        );
    }
}

#[test]
fn the_same_bounds_keep_the_view_the_viewer_moved_to() {
    let (camera, bounds) = started();
    let moved = camera.dragged([40.0, 20.0], 400.0);

    assert_eq!(moved.reframed(SQUARE, &bounds, &bounds), moved);
}

#[test]
fn a_new_shape_of_canvas_refits_from_where_a_refitted_camera_looks() {
    let [before, after, ..] = boxes();
    let reframed = Camera::start(SQUARE, &before)
        .dragged([40.0, 20.0], 400.0)
        .reframed(SQUARE, &before, &after);

    let resized = reframed.resized(WIDE, &after);

    assert_eq!(
        (resized.pose.polar, resized.pose.azimuth),
        (reframed.pose.polar, reframed.pose.azimuth)
    );
    assert_ne!(resized.pose.distance, reframed.pose.distance);
}

#[test]
fn zooming_out_from_beyond_the_far_limit_never_comes_closer() {
    let [bounds, ..] = boxes();
    let far_on_tall = Camera::start(TALL, &bounds).zoomed(1e6, TALL, &bounds, None);

    let zoomed = far_on_tall.zoomed(1.2, WIDE, &bounds, None);

    assert!(
        zoomed.pose.distance >= far_on_tall.pose.distance,
        "{} came closer than {}",
        zoomed.pose.distance,
        far_on_tall.pose.distance
    );
}

#[test]
fn zooming_in_from_beyond_the_far_limit_comes_closer() {
    let [bounds, ..] = boxes();
    let far_on_tall = Camera::start(TALL, &bounds).zoomed(1e6, TALL, &bounds, None);

    let zoomed = far_on_tall.zoomed(0.9, WIDE, &bounds, None);

    assert!(zoomed.pose.distance < far_on_tall.pose.distance);
}

#[test]
fn a_zoom_by_one_leaves_the_camera_as_it_was() {
    let (camera, bounds) = started();

    assert_eq!(camera.zoomed(1.0, SQUARE, &bounds, None), camera);
}

#[test]
fn a_drag_of_nothing_leaves_the_camera_as_it_was() {
    let (camera, _) = started();

    assert_eq!(camera.dragged([0.0, 0.0], 400.0), camera);
}

#[test]
fn after_many_turns_a_one_pixel_drag_still_turns_by_its_share() {
    let (camera, _) = started();
    let spun = (0..100_000).fold(camera, |camera, _| camera.dragged([400.0, 0.0], 400.0));

    let nudged = spun.dragged([1.0, 0.0], 400.0);

    assert!(
        (0.0..std::f32::consts::TAU).contains(&spun.pose.azimuth),
        "{}",
        spun.pose.azimuth
    );
    let step = turn(spun.pose.azimuth, nudged.pose.azimuth).abs();
    assert!(
        (step - std::f32::consts::TAU / 400.0).abs() < 1e-4,
        "{step}"
    );
}

#[test]
fn spinning_turns_around_the_cube_at_its_height_and_distance() {
    let (camera, _) = started();

    let spun = camera.spun(0.5);

    assert!((turn(camera.pose.azimuth, spun.pose.azimuth).abs() - 0.5).abs() < 1e-5);
    assert_eq!(
        (spun.pose.target, spun.pose.polar, spun.pose.distance),
        (camera.pose.target, camera.pose.polar, camera.pose.distance)
    );
}

#[test]
fn spinning_by_itself_is_not_the_viewer_moving_the_camera() {
    let (camera, _) = started();

    assert!(!camera.spun(0.5).moved);
    assert!(camera.dragged([10.0, 0.0], 400.0).spun(0.5).moved);
}

#[test]
fn spinning_turns_the_same_way_as_dragging_right() {
    let (camera, _) = started();

    let spun = camera.spun(0.1);
    let dragged = camera.dragged([10.0, 0.0], 400.0);

    assert_eq!(
        turn(camera.pose.azimuth, spun.pose.azimuth).signum(),
        turn(camera.pose.azimuth, dragged.pose.azimuth).signum()
    );
}

#[test]
fn the_camera_looks_along_toward_and_right_is_the_right_of_the_screen() {
    let (camera, bounds) = started();
    let camera = camera.dragged([70.0, -30.0], 400.0);
    let matrix = camera.matrix(SQUARE, &bounds);
    let target = camera.pose.target;
    let (toward, right) = (camera.toward(), camera.right());
    let along = |direction: [f32; 3]| std::array::from_fn(|i| target[i] + direction[i]);

    let [x, y, _] = screen(matrix, along(toward));
    assert!(
        x.abs() < 1e-4 && y.abs() < 1e-4,
        "toward is the line of sight: {x} {y}"
    );
    let [x, y, _] = screen(matrix, along(right));
    assert!(x > 0.0 && y.abs() < 1e-4, "right is right: {x} {y}");
    assert!((toward[0] * right[0] + toward[1] * right[1] + toward[2] * right[2]).abs() < 1e-5);
}

#[test]
fn up_is_the_up_of_the_screen() {
    let (camera, bounds) = started();
    let camera = camera.dragged([70.0, -30.0], 400.0);
    let matrix = camera.matrix(SQUARE, &bounds);
    let target = camera.pose.target;
    let up = camera.up();

    let [x, y, _] = screen(matrix, std::array::from_fn(|i| target[i] + up[i]));
    assert!(x.abs() < 1e-4 && y > 0.0, "up is up: {x} {y}");
    assert!((up[0] * up[0] + up[1] * up[1] + up[2] * up[2] - 1.0).abs() < 1e-5);
}

#[test]
fn a_corner_on_the_line_of_sight_and_the_bars_around_it_stay_inside_the_depth_range() {
    // A box as long on each axis as the start direction, so the line of
    // sight runs through its nearest and farthest corners.
    let half = [1.2, 1.0, 1.6].map(|c| c * 3.0);
    let bounds = Bounds {
        low: half.map(|c| -c),
        high: half,
    };
    let matrix = fit(SQUARE, &bounds);
    let reach = matrix_render::axes::REACH;

    for corner in [bounds.high, bounds.low] {
        for axis in 0..3 {
            for side in [-reach, reach] {
                let mut point = corner;
                point[axis] += side;
                let [_, _, depth] = screen(matrix, point);
                assert!(depth > -1.0 && depth < 1.0, "{point:?} at depth {depth}");
            }
        }
    }
}

#[test]
fn a_point_is_seen_where_the_matrix_draws_it_in_half_heights_of_the_screen() {
    let (camera, bounds) = started();
    let camera = camera.dragged([40.0, 25.0], 400.0);

    for aspect in [WIDE, SQUARE, TALL] {
        let matrix = camera.matrix(aspect, &bounds);
        for point in corners(&bounds) {
            let [x, y, _] = screen(matrix, point);
            let (at, _) = camera.seen(point).expect("in front of the camera");
            assert!((at[0] - x * aspect).abs() < 1e-4, "{point:?}: {at:?} {x}");
            assert!((at[1] - y).abs() < 1e-4, "{point:?}: {at:?} {y}");
        }
    }
}

#[test]
fn a_cell_across_the_line_of_sight_is_seen_as_long_as_the_scale_there_shorter_farther() {
    let (camera, bounds) = started();
    let right = camera.right();
    let across = |point: [f32; 3]| -> [f32; 3] { std::array::from_fn(|i| point[i] + right[i]) };
    let length = |point: [f32; 3]| {
        let (from, scale) = camera.seen(point).expect("in front");
        let (to, _) = camera.seen(across(point)).expect("in front");
        ((to[0] - from[0]).hypot(to[1] - from[1]), scale)
    };
    let (near, near_scale) = length(bounds.high);
    let (far, far_scale) = length(bounds.low);

    assert!((near - near_scale).abs() < 1e-4, "{near} {near_scale}");
    assert!((far - far_scale).abs() < 1e-4, "{far} {far_scale}");
    assert!(far < near, "{far} {near}");
}

#[test]
fn a_point_behind_the_camera_is_not_seen() {
    let (camera, _) = started();
    let behind = std::array::from_fn(|i| {
        camera.pose.target[i] + camera.toward()[i] * camera.pose.distance * 2.0
    });

    assert_eq!(camera.seen(behind), None);
}

#[test]
fn bounds_including_points_hold_the_box_and_every_point() {
    let box_ = Bounds {
        low: [-1.0, -1.0, -1.0],
        high: [1.0, 1.0, 1.0],
    };

    let grown = box_.including(&[[3.0, 0.0, 0.0], [0.0, -2.0, 0.5]]);

    assert_eq!(
        grown,
        Bounds {
            low: [-1.0, -2.0, -1.0],
            high: [3.0, 1.0, 1.0],
        }
    );
    assert_eq!(box_.including(&[]), box_);
}

/// The faces a head-on view looks at, as DISPLAY.md turns them: an account
/// slice from its left, a product slice from above with the back up, and a
/// metric slice from the front.
fn faces() -> [Face; 3] {
    [
        Face {
            bounds: Bounds {
                low: [-5.5, -4.0, -7.5],
                high: [-4.5, 4.0, 7.5],
            },
            toward: [-1.0, 0.0, 0.0],
            up: [0.0, 1.0, 0.0],
        },
        Face {
            bounds: Bounds {
                low: [-3.0, 4.5, -7.5],
                high: [3.0, 5.5, 7.5],
            },
            toward: [0.0, 1.0, 0.0],
            up: [0.0, 0.0, -1.0],
        },
        Face {
            bounds: Bounds {
                low: [-3.0, -4.0, 8.5],
                high: [3.0, 4.0, 9.5],
            },
            toward: [0.0, 0.0, 1.0],
            up: [0.0, 1.0, 0.0],
        },
    ]
}

fn plus(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

fn middle(bounds: &Bounds) -> [f32; 3] {
    let ([lx, ly, lz], [hx, hy, hz]) = (bounds.low, bounds.high);
    [(lx + hx) / 2.0, (ly + hy) / 2.0, (lz + hz) / 2.0]
}

#[test]
fn a_head_on_view_looks_at_the_middle_of_the_face_with_its_up_up() {
    for face in faces() {
        let camera = Camera::facing(SQUARE, &face);
        let matrix = camera.matrix(SQUARE, &face.bounds);
        let centre = middle(&face.bounds);
        let [ux, uy, uz] = face.up;
        let [tx, ty, tz] = face.toward;
        let right = [uy * tz - uz * ty, uz * tx - ux * tz, ux * ty - uy * tx];

        let [x, y, _] = screen(matrix, centre);
        assert!(
            x.abs() < 1e-4 && y.abs() < 1e-4,
            "{face:?}: middle at {x} {y}"
        );
        let [x, y, _] = screen(matrix, plus(centre, face.up));
        assert!(x.abs() < 1e-4 && y > 0.0, "{face:?}: up at {x} {y}");
        let [x, y, _] = screen(matrix, plus(centre, right));
        assert!(x > 0.0 && y.abs() < 1e-4, "{face:?}: right at {x} {y}");
        assert!(!camera.moved);
    }
}

#[test]
fn a_head_on_view_fits_the_whole_face_on_a_wide_a_square_and_a_tall_screen() {
    for face in faces() {
        for aspect in [WIDE, SQUARE, TALL] {
            let matrix = Camera::facing(aspect, &face).matrix(aspect, &face.bounds);
            let landed: Vec<[f32; 3]> = corners(&face.bounds)
                .into_iter()
                .map(|corner| screen(matrix, corner))
                .collect();
            for [x, y, _] in &landed {
                assert!(
                    x.abs() <= 1.0 && y.abs() <= 1.0,
                    "{face:?} at {aspect}: {x} {y}"
                );
            }
            let reach = landed
                .iter()
                .map(|[x, y, _]| x.abs().max(y.abs()))
                .fold(0.0, f32::max);
            assert!(reach > 0.85, "{face:?} at {aspect}: fills {reach}");
        }
    }
}

#[test]
fn every_point_on_the_ray_through_a_point_of_the_screen_is_seen_at_that_point() {
    let bounds = Bounds {
        low: [-2.0, -1.0, -3.0],
        high: [2.0, 1.0, 3.0],
    };
    let camera = Camera::start(1.5, &bounds);

    for screen in [[0.0, 0.0], [0.7, -0.4], [-1.3, 0.9]] {
        let ray = camera.ray(screen);
        for far in [1.0, 5.0, 20.0] {
            let point = std::array::from_fn(|i| ray.from[i] + ray.along[i] * far);
            let ([x, y], _) = camera.seen(point).expect("in front");
            assert!(
                (x - screen[0]).abs() < 1e-4 && (y - screen[1]).abs() < 1e-4,
                "{screen:?} at {far}"
            );
        }
    }
}

#[test]
fn the_camera_stands_its_distance_from_the_target_towards_itself() {
    let camera = Camera::start(SQUARE, &boxes()[0]);
    let Pose {
        target, distance, ..
    } = camera.pose;

    let position = camera.position();

    for ((p, t), toward) in position.iter().zip(target).zip(camera.toward()) {
        assert!((p - t - toward * distance).abs() < 1e-4, "{position:?}");
    }
}

#[test]
fn the_headlight_comes_from_halfway_between_the_cameras_up_and_its_back() {
    // As the TypeScript engine's headlight: a DirectionalLight at the
    // camera's (0, 1, 0) shining at its (0, 0, -1).
    let half = std::f32::consts::FRAC_1_SQRT_2;
    let expected = [[-half, half, 0.0], [0.0, half, -half], [0.0, half, half]];
    for (face, expected) in faces().iter().zip(expected) {
        let headlight = Camera::facing(SQUARE, face).headlight();

        for (got, expected) in headlight.iter().zip(expected) {
            assert!(
                (got - expected).abs() < 1e-5,
                "{:?}: {headlight:?}",
                face.toward
            );
        }
    }
}

fn unit(a: [f32; 3]) -> [f32; 3] {
    let length = (a[0] * a[0] + a[1] * a[1] + a[2] * a[2]).sqrt();
    a.map(|c| c / length)
}

fn near3(a: [f32; 3], b: [f32; 3], within: f32) -> bool {
    a.iter().zip(b).all(|(a, b)| (a - b).abs() < within)
}

#[test]
fn the_camera_starts_looking_from_the_typescript_engines_direction() {
    let (camera, _) = started();

    let toward = camera.toward();

    assert!(near3(toward, unit([1.0, 1.45, 1.3]), 1e-5), "{toward:?}");
}

#[test]
fn the_camera_sees_with_the_typescript_engines_fifty_degree_field_of_view() {
    let (camera, _) = started();
    let above = plus(
        camera.pose.target,
        camera.up().map(|c| c * camera.pose.distance),
    );

    let ([_, y], _) = camera.seen(above).unwrap();

    assert!((y - 1.0 / 25f32.to_radians().tan()).abs() < 1e-4, "{y}");
}

fn dot(a: [f32; 3], b: [f32; 3]) -> f32 {
    a.iter().zip(b).map(|(a, b)| a * b).sum()
}

/// The TypeScript engine's `startView` distance: each corner is on the
/// screen once the camera is as far as its share toward the camera and its
/// reach across over the tangent of half the field of view that way, and
/// then 5% farther, but never nearer than 1.
fn typescript_fit(camera: &Camera, aspect: f32, bounds: &Bounds) -> f32 {
    let half = 25f32.to_radians().tan();
    let middle = middle(bounds);
    let farthest = corners(bounds)
        .into_iter()
        .map(|corner| {
            let mut from_middle = [0.0; 3];
            for (out, (c, m)) in from_middle.iter_mut().zip(corner.iter().zip(middle)) {
                *out = c - m;
            }
            let towards = dot(from_middle, camera.toward());
            let up = dot(from_middle, camera.up()).abs() / half;
            let right = dot(from_middle, camera.right()).abs() / (half * aspect);
            towards + up.max(right)
        })
        .fold(0.0, f32::max);
    (farthest * 1.05).max(1.0)
}

#[test]
fn the_camera_starts_as_far_as_the_typescript_engine_fits_the_bounds() {
    let small = Bounds {
        low: [-0.1; 3],
        high: [0.1; 3],
    };
    for bounds in boxes().into_iter().chain([small]) {
        for aspect in [WIDE, SQUARE, TALL] {
            let camera = Camera::start(aspect, &bounds);

            let expected = typescript_fit(&camera, aspect, &bounds);
            assert!(
                (camera.pose.distance - expected).abs() < 1e-3,
                "{bounds:?} at {aspect}: {} against {expected}",
                camera.pose.distance
            );
        }
    }
}

#[test]
fn a_head_on_view_stands_where_the_typescript_engine_faces_the_slice() {
    // The metric face is 6 across and 8 high, centred on (0, 0, 9). The
    // TypeScript engine's `frontView` stands 5% past fitting the wider of
    // its height over tan 25° and its width over tan 25° times the aspect,
    // and then half a block more, from the face's front to its middle.
    let [.., face] = faces();
    for (aspect, distance) in [(WIDE, 9.406_929), (SQUARE, 9.406_929), (TALL, 13.910_394)] {
        let camera = Camera::facing(aspect, &face);

        assert!(
            (camera.pose.distance - distance).abs() < 1e-3,
            "at {aspect}: {}",
            camera.pose.distance
        );
        assert!(near3(camera.pose.target, [0.0, 0.0, 9.0], 1e-5));
    }
}
