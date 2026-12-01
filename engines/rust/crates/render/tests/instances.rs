use matrix_render::instances::{Block, blocks};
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
