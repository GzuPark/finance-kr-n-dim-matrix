use matrix_render::instances::{Block, blocks, layers, opacity};
use matrix_render::motion::Shown;
use matrix_view::{CELL, Look, Tone};

#[test]
fn an_empty_cell_gives_no_block() {
    assert_eq!(blocks([([0, 0, 0], Look::Empty)]), vec![]);
}

#[test]
fn a_block_cell_gives_a_block_of_its_tone_at_its_place_in_cells() {
    let at = [CELL, -CELL / 2, 2 * CELL];

    assert_eq!(
        blocks([(at, Look::Block(Tone::Exempt))]),
        vec![Block {
            at: [1.0, -0.5, 2.0],
            tone: Tone::Exempt,
        }]
    );
}

#[test]
fn blocks_keep_the_order_of_the_cells() {
    let cells = [
        ([0, 0, 0], Look::Block(Tone::Value)),
        ([CELL, 0, 0], Look::Empty),
        ([2 * CELL, 0, 0], Look::Block(Tone::Pending)),
    ];

    let tones: Vec<Tone> = blocks(cells).iter().map(|block| block.tone).collect();

    assert_eq!(tones, [Tone::Value, Tone::Pending]);
}

fn shown(at: [f32; 3], opacity: f32) -> Shown {
    Shown {
        at,
        tone: Tone::Value,
        opacity,
    }
}

#[test]
fn solid_blocks_are_drawn_apart_from_faint_ones_and_unseen_ones_not_at_all() {
    let blocks = [
        shown([0.0, 0.0, 0.0], 1.0),
        shown([1.0, 0.0, 0.0], 0.5),
        shown([2.0, 0.0, 0.0], 0.0),
    ];

    let layers = layers(&blocks, [0.0, 0.0, 1.0]);

    assert_eq!(layers.solid, [shown([0.0, 0.0, 0.0], 1.0)]);
    assert_eq!(layers.faint, [shown([1.0, 0.0, 0.0], 0.5)]);
}

#[test]
fn faint_blocks_are_drawn_from_the_farthest_from_the_camera_to_the_nearest() {
    let blocks = [
        shown([0.0, 0.0, 2.0], 0.5),
        shown([0.0, 0.0, -3.0], 0.5),
        shown([0.0, 0.0, 0.0], 0.5),
    ];

    let from_front: Vec<f32> = layers(&blocks, [0.0, 0.0, 1.0])
        .faint
        .iter()
        .map(|b| b.at[2])
        .collect();
    let from_back: Vec<f32> = layers(&blocks, [0.0, 0.0, -1.0])
        .faint
        .iter()
        .map(|b| b.at[2])
        .collect();

    assert_eq!(from_front, [-3.0, 0.0, 2.0]);
    assert_eq!(from_back, [2.0, 0.0, -3.0]);
}

#[test]
fn a_dimmed_cell_is_faint_enough_to_see_behind_and_any_other_is_solid() {
    let faint = opacity(true);

    assert!(faint > 0.0 && faint < 0.5, "{faint}");
    assert_eq!(opacity(false), 1.0);
}

#[test]
fn a_dimmed_cell_is_as_faint_as_the_typescript_engine_draws_it() {
    // FAINT_OPACITY in engines/typescript/src/renderer/cells.ts.
    assert_eq!(opacity(true), 0.12);
}
