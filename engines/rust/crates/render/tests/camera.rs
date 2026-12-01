use matrix_render::camera::fixed;
use matrix_render::instances::Block;
use matrix_view::Tone;

/// Where `point` lands on screen, as normalized device coordinates.
fn screen(matrix: [f32; 16], point: [f32; 3]) -> [f32; 3] {
    let [x, y, z] = point;
    let m = |i: usize| matrix.get(i).copied().unwrap_or(f32::NAN);
    let row = |r: usize| m(r) * x + m(4 + r) * y + m(8 + r) * z + m(12 + r);
    let w = row(3);
    assert!(w > 0.0, "{point:?} is behind the camera");
    [row(0) / w, row(1) / w, row(2) / w]
}

fn block(at: [f32; 3]) -> Block {
    Block {
        at,
        tone: Tone::Value,
    }
}

/// Blocks at the corners of a cube of 6 × 8 × 15 cells.
fn corners() -> Vec<Block> {
    let mut blocks = Vec::new();
    for x in [-2.5, 2.5] {
        for y in [-3.5, 3.5] {
            for z in [-7.0, 7.0] {
                blocks.push(block([x, y, z]));
            }
        }
    }
    blocks
}

#[test]
fn the_middle_of_the_cube_is_the_middle_of_the_screen() {
    let [x, y, _] = screen(fixed(4.0 / 3.0, &corners()), [0.0, 0.0, 0.0]);

    assert!(x.abs() < 1e-5 && y.abs() < 1e-5, "{x} {y}");
}

#[test]
fn up_in_the_cube_is_up_on_the_screen() {
    let matrix = fixed(4.0 / 3.0, &corners());
    let [_, high, _] = screen(matrix, [0.0, 1.0, 0.0]);
    let [_, low, _] = screen(matrix, [0.0, -1.0, 0.0]);

    assert!(high > low, "{high} {low}");
}

#[test]
fn every_cell_of_every_block_is_on_a_wide_or_a_tall_screen() {
    for blocks in [corners(), vec![block([0.0, 0.0, 0.0])], vec![]] {
        for aspect in [0.5, 1.0, 4.0 / 3.0, 2.0] {
            let matrix = fixed(aspect, &blocks);
            for block in &blocks {
                for corner in 0..8 {
                    let point = [0, 1, 2].map(|axis| {
                        let side = if corner >> axis & 1 == 0 { -0.5 } else { 0.5 };
                        block.at[axis] + side
                    });
                    let landed = screen(matrix, point);
                    assert!(
                        landed.iter().all(|c| (-1.0..=1.0).contains(c)),
                        "aspect {aspect}: {point:?} lands at {landed:?}"
                    );
                }
            }
        }
    }
}

#[test]
fn a_canvas_without_width_or_height_still_gets_a_finite_view() {
    for aspect in [0.0, -1.0, f32::NAN, f32::INFINITY] {
        let matrix = fixed(aspect, &corners());

        assert!(
            matrix.iter().all(|c| c.is_finite()),
            "aspect {aspect}: {matrix:?}"
        );
    }
}
