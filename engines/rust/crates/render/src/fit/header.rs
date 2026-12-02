//! Where the names of a head-on view's rows and columns go. Every length
//! here is in cells, on the plane of the face: `x` to the viewer's right
//! and `y` up. RUST_ENGINE.md "정면의 행과 열 이름".

use crate::fit::Label;

/// How large a name's letters are, the room round them, and how wide the
/// letters may be before they are made smaller, down to `LEAST_SIZE`, in
/// cells: the TypeScript engine's `HEADER_SIZE`, `HEADER_PADDING`,
/// `HEADER_MAX_WIDTH` and `HEADER_MIN_SIZE`.
const SIZE: f32 = 0.2;
const PADDING: f32 = 0.04;
const MOST_WIDTH: f32 = 3.2;
const LEAST_SIZE: f32 = 0.15;

/// How far apart lines would be, as a share of the letters' size: a name
/// is as high as one line and a padding.
const LINE_HEIGHT: f32 = 1.15;

/// Pixels a cell a name is written at: the TypeScript engine's
/// `TEXT_DENSITY`.
const DENSITY: f32 = 280.0;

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

/// How wide and high the name written on `label` is, in cells.
pub fn size(label: &Label) -> [f32; 2] {
    [label.width as f32 / DENSITY, label.height as f32 / DENSITY]
}

/// The label `text` is written on, as the TypeScript engine's
/// `headerTexture` writes it: `SIZE` big, made smaller to be `MOST_WIDTH`
/// wide but no smaller than `LEAST_SIZE`, with `PADDING` before it and
/// after it and half a `PADDING` above and below one line. `measure`
/// gives how wide a text is in pixels at a font size: the browser's
/// `measureText`.
pub fn label(text: &str, measure: impl Fn(&str, f32) -> f32) -> Label {
    let probe = measure(text, DENSITY) / DENSITY;
    let size = (MOST_WIDTH / probe.max(0.01)).clamp(LEAST_SIZE, SIZE);
    let width = probe * size + PADDING * 2.0;
    let height = size * LINE_HEIGHT + PADDING;
    Label {
        width: (width * DENSITY).ceil().max(1.0) as u32,
        height: (height * DENSITY).ceil().max(1.0) as u32,
        font: size * DENSITY,
        left: PADDING * DENSITY,
    }
}

/// Which way a name grows from the cells, on the face.
#[derive(Clone, Copy, PartialEq)]
enum Way {
    /// A row's name, to the left or the right.
    Sideways,
    /// A column's name, above the cells.
    Up,
    /// A column's name, below the cells.
    Down,
}

impl Way {
    /// The way of `away`, or `None` when it has no part on the face.
    fn of([ax, ay]: [f32; 2]) -> Option<Way> {
        if ax.abs() > ay.abs() {
            Some(Way::Sideways)
        } else if ay > 0.0 {
            Some(Way::Up)
        } else if ay < 0.0 {
            Some(Way::Down)
        } else {
            None
        }
    }
}

/// The corners of each of `names`, in their order, as left bottom, right
/// bottom, left top, right top of its text. A row's name, going sideways,
/// ends by the cells, level with its row, and grows away. A column's name,
/// going up or down, is centred on its column; when any column's name is
/// wider than a column, every one starts at its column and leans 45
/// degrees away from the cells about the middle of its left side, as the
/// TypeScript engine's `layoutHeaders` leans it, so they keep one look. A
/// name whose `away` has no part on the face has no place.
pub fn place(names: &[Name]) -> Vec<Option<[[f32; 2]; 4]>> {
    let lean = names.iter().any(|name| {
        matches!(Way::of(name.away), Some(Way::Up | Way::Down)) && name.size[0] > COLUMN_ROOM
    });
    let slant = std::f32::consts::FRAC_PI_4;
    names
        .iter()
        .map(|name| {
            let [ax, ay] = name.away;
            let origin = [name.at[0] - ax * INSET, name.at[1] - ay * INSET];
            let (anchor, angle) = match Way::of(name.away)? {
                Way::Sideways => ([if ax < 0.0 { 1.0 } else { 0.0 }, 0.5], 0.0),
                Way::Up if lean => ([0.0, 0.5], slant),
                Way::Down if lean => ([0.0, 0.5], -slant),
                Way::Up => ([0.5, 0.0], 0.0),
                Way::Down => ([0.5, 1.0], 0.0),
            };
            Some(corners(name.size, anchor, origin, angle))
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
