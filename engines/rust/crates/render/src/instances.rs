use matrix_view::{CELL, Look, Tone};

/// One block to draw: its centre in cells, and the name of its colour.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Block {
    pub at: [f32; 3],
    pub tone: Tone,
}

/// The blocks of `cells`, each a cell's place and look as the model gives
/// them, in the cells' order. An empty cell draws nothing.
pub fn blocks(cells: impl IntoIterator<Item = ([i32; 3], Look)>) -> Vec<Block> {
    cells
        .into_iter()
        .filter_map(|(at, look)| match look {
            Look::Block(tone) => Some(Block {
                at: at.map(|unit| unit as f32 / CELL as f32),
                tone,
            }),
            Look::Empty => None,
        })
        .collect()
}
