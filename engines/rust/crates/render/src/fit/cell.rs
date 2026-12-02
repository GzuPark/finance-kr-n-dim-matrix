//! How the text of a cell fits on the face of its block. RUST_ENGINE.md
//! "정면의 칸 글자".

/// How large a cell's text is when it has room, as a share of the side of
/// the square it is written on.
const PREFERRED: f32 = 0.28;

/// The room kept clear at each side of the square, for the block's rounded
/// edges: 0.06 of a block 0.8 wide.
const MARGIN: f32 = 0.075;

/// How large the footnote numbers are, how far they rise above the middle
/// of the text, and the gap before them, as shares of the text's size.
const MARK_SHARE: f32 = 0.55;
const RISE_SHARE: f32 = 0.32;
const GAP_SHARE: f32 = 0.05;

/// A cell's text as a 2D canvas writes it on a square, in pixels: the text
/// `font` big from `left` to `right`, centred up and down, then its
/// footnote numbers `mark_font` big from `mark_left`, raised by
/// `mark_rise`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Lettering {
    pub font: f32,
    pub left: f32,
    pub right: f32,
    pub mark_font: f32,
    pub mark_left: f32,
    pub mark_rise: f32,
}

/// `text` and its footnote numbers `marks` on a square `side` pixels wide,
/// in one line. They are `PREFERRED` large where they fit inside the
/// margins, and made smaller together until they do where they do not.
/// `measure` gives how wide a text is in pixels at a font size: the
/// browser's `measureText`. A text's width grows with its size, so it is
/// measured once.
pub fn lettering(
    text: &str,
    marks: &str,
    side: f32,
    measure: impl Fn(&str, f32) -> f32,
) -> Lettering {
    let preferred = side * PREFERRED;
    let marked = |font: f32| {
        if marks.is_empty() {
            0.0
        } else {
            font * GAP_SHARE + measure(marks, font * MARK_SHARE)
        }
    };
    let wide = measure(text, preferred);
    let whole = wide + marked(preferred);
    let room = side * (1.0 - 2.0 * MARGIN);
    let scale = if whole > room { room / whole } else { 1.0 };
    let font = preferred * scale;
    let left = (side - whole * scale) / 2.0;
    let right = left + wide * scale;
    Lettering {
        font,
        left,
        right,
        mark_font: font * MARK_SHARE,
        mark_left: right + font * GAP_SHARE,
        mark_rise: font * RISE_SHARE,
    }
}

/// How far in front of a block's face its text stands, in cells, so the
/// face does not hide it.
const LIFT: f32 = 0.004;

/// The corners of the square a cell's text is drawn on: the face of the
/// block `side` wide at `at` that looks `toward` the viewer, `up` on the
/// screen, just in front of it. They go left bottom, right bottom, left
/// top, right top, as the viewer of the face sees them.
pub fn quad(at: [f32; 3], toward: [f32; 3], up: [f32; 3], side: f32) -> [[f32; 3]; 4] {
    let [ux, uy, uz] = up;
    let [tx, ty, tz] = toward;
    let right = [uy * tz - uz * ty, uz * tx - ux * tz, ux * ty - uy * tx];
    let half = side / 2.0;
    let point = |across: f32, high: f32| -> [f32; 3] {
        std::array::from_fn(|i| {
            let of = |v: [f32; 3]| v.get(i).copied().unwrap_or(0.0);
            of(at) + of(toward) * (half + LIFT) + of(right) * across + of(up) * high
        })
    };
    [
        point(-half, -half),
        point(half, -half),
        point(-half, half),
        point(half, half),
    ]
}
