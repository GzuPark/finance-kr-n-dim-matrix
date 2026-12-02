use matrix_render::camera::Ray;
use matrix_render::pick::{Hit, first};

const SIDE: f32 = 0.8;

/// Looking down `-z` from `z = 10` through `[x, y]`.
fn down(x: f32, y: f32) -> Ray {
    Ray {
        from: [x, y, 10.0],
        along: [0.0, 0.0, -1.0],
    }
}

#[test]
fn the_nearest_of_the_blocks_on_the_ray_is_pointed_at() {
    let blocks = [
        ("far", [0.0, 0.0, 0.0], false),
        ("near", [0.0, 0.0, 2.0], false),
    ];

    assert_eq!(
        first(&down(0.1, -0.2), blocks, SIDE),
        Some(Hit::Block("near"))
    );
}

#[test]
fn a_ray_between_the_blocks_points_at_nothing() {
    let blocks = [
        ("left", [0.0, 0.0, 0.0], false),
        ("right", [1.0, 0.0, 0.0], false),
    ];

    assert_eq!(first(&down(0.5, 0.0), blocks, SIDE), None);
}

#[test]
fn a_faint_block_in_front_is_met_first_and_not_the_block_behind_it() {
    let blocks = [
        ("behind", [0.0, 0.0, 0.0], false),
        ("faint", [0.0, 0.0, 2.0], true),
    ];

    assert_eq!(first(&down(0.0, 0.0), blocks, SIDE), Some(Hit::Faint));
}

#[test]
fn a_faint_block_behind_leaves_the_solid_block_in_front_pointed_at() {
    let blocks = [
        ("faint", [0.0, 0.0, 0.0], true),
        ("front", [0.0, 0.0, 2.0], false),
    ];

    assert_eq!(
        first(&down(0.0, 0.0), blocks, SIDE),
        Some(Hit::Block("front"))
    );
}

#[test]
fn a_block_behind_the_camera_is_not_pointed_at() {
    let blocks = [("behind", [0.0, 0.0, 12.0], false)];

    assert_eq!(first(&down(0.0, 0.0), blocks, SIDE), None);
}

#[test]
fn a_ray_along_a_side_of_the_box_still_finds_a_block_it_goes_through() {
    let along_x = Ray {
        from: [-10.0, 0.1, 0.2],
        along: [1.0, 0.0, 0.0],
    };
    let blocks = [("block", [0.0, 0.0, 0.0], false)];

    assert_eq!(first(&along_x, blocks, SIDE), Some(Hit::Block("block")));
}

#[test]
fn a_ray_from_inside_a_block_passes_it_as_the_typescript_engine_meets_only_front_faces() {
    let blocks = [
        ("around", [0.0, 0.0, 10.0], false),
        ("ahead", [0.0, 0.0, 8.0], false),
    ];

    assert_eq!(
        first(&down(0.1, 0.1), blocks, SIDE),
        Some(Hit::Block("ahead"))
    );
}

#[test]
fn a_ray_from_inside_a_faint_block_passes_it_too() {
    let blocks = [
        ("around", [0.0, 0.0, 10.0], true),
        ("ahead", [0.0, 0.0, 8.0], false),
    ];

    assert_eq!(
        first(&down(0.1, 0.1), blocks, SIDE),
        Some(Hit::Block("ahead"))
    );
}
