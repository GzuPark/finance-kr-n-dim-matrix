//! Where the names of a head-on view's rows and columns go. Every length
//! here is in cells, on the plane of the face: `x` to the viewer's right
//! and `y` up. RUST_ENGINE.md "정면의 행과 열 이름".

use crate::fit::Label;

/// How high a name is, and how wide it may be before it is made smaller.
const HEIGHT: f32 = 0.32;
const MOST_WIDTH: f32 = 3.2;

/// How much nearer the cells than its `at` a name starts, so it stands a
/// little off the blocks: 0.15 past the face of a block 0.8 wide.
const INSET: f32 = 0.45;

/// A column name wider than this, in cells, would reach the next column's.
const COLUMN_ROOM: f32 = 0.9;

/// A name to place: where it starts, one cell out from the cells in line
/// with its row or column, the unit direction away from the cells, and
/// how wide and high it is.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Name {
    pub at: [f32; 2],
    pub away: [f32; 2],
    pub size: [f32; 2],
}

/// How wide and high the name written on `label` is: `HEIGHT` high, made
/// smaller with its shape kept when that would be wider than `MOST_WIDTH`.
pub fn size(label: &Label) -> [f32; 2] {
    let shape = label.width as f32 / label.height.max(1) as f32;
    let height = HEIGHT.min(MOST_WIDTH / shape);
    [height * shape, height]
}

/// The corners of each of `names`, in their order, as left bottom, right
/// bottom, left top, right top of its text. A row's name, going sideways,
/// ends by the cells, level with its row, and grows away. A column's name,
/// going up or down, is centred on its column; when any column's name is
/// wider than a column, every one starts at its column and leans 45
/// degrees away from the cells, so they keep one look.
pub fn place(names: &[Name]) -> Vec<[[f32; 2]; 4]> {
    let row = |name: &Name| name.away[0].abs() > name.away[1].abs();
    let lean = names
        .iter()
        .any(|name| !row(name) && name.size[0] > COLUMN_ROOM);
    names
        .iter()
        .map(|name| {
            let [ax, ay] = name.away;
            let origin = [name.at[0] - ax * INSET, name.at[1] - ay * INSET];
            let (anchor, angle) = if row(name) {
                ([if ax < 0.0 { 1.0 } else { 0.0 }, 0.5], 0.0)
            } else if lean {
                let slant = std::f32::consts::FRAC_PI_4;
                if ay > 0.0 {
                    ([0.0, 0.0], slant)
                } else {
                    ([0.0, 1.0], -slant)
                }
            } else {
                ([0.5, if ay > 0.0 { 0.0 } else { 1.0 }], 0.0)
            };
            corners(name.size, anchor, origin, angle)
        })
        .collect()
}

/// The corners of a box `size` big, turned by `angle` counterclockwise
/// about the point `anchor` of it (shares of its width and height from its
/// left bottom), which is put on `origin`.
fn corners(size: [f32; 2], anchor: [f32; 2], origin: [f32; 2], angle: f32) -> [[f32; 2]; 4] {
    let (sin, cos) = angle.sin_cos();
    let [width, height] = size;
    let [ax, ay] = anchor;
    let [ox, oy] = origin;
    [[0.0, 0.0], [1.0, 0.0], [0.0, 1.0], [1.0, 1.0]].map(|[x, y]| {
        let (dx, dy) = ((x - ax) * width, (y - ay) * height);
        [ox + dx * cos - dy * sin, oy + dx * sin + dy * cos]
    })
}
