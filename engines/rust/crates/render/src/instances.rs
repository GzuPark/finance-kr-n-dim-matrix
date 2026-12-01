use matrix_view::{CELL, Look, Tone};

use crate::motion::Shown;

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

/// The blocks of a picture in the order they are drawn.
#[derive(Debug, Clone, PartialEq)]
pub struct Layers {
    pub solid: Vec<Shown>,
    pub faint: Vec<Shown>,
}

/// The solid blocks of `blocks`, then the faint ones from the farthest from
/// the camera to the nearest, so each faint one blends over what is behind
/// it. `toward` is the direction to the camera. A block not seen at all is
/// not drawn.
pub fn layers<'a>(blocks: impl IntoIterator<Item = &'a Shown>, toward: [f32; 3]) -> Layers {
    let (solid, mut faint): (Vec<Shown>, Vec<Shown>) = blocks
        .into_iter()
        .filter(|block| block.opacity > 0.0)
        .partition(|block| block.opacity >= 1.0);
    let near = |block: &Shown| -> f32 { block.at.iter().zip(toward).map(|(a, b)| a * b).sum() };
    faint.sort_by(|a, b| near(a).total_cmp(&near(b)));
    Layers { solid, faint }
}
