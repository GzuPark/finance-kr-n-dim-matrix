//! How the text of a cell fits on the face of its block. RUST_ENGINE.md
//! "정면의 칸 글자".

/// How large a cell's text is when it has room, as a share of the side of
/// the square it is written on: the TypeScript engine's `PREFERRED`, 0.22
/// of a block 0.8 wide.
const PREFERRED: f32 = 0.275;

/// The room kept clear at each side of the square, for the block's rounded
/// edges: 0.06 of a block 0.8 wide.
const MARGIN: f32 = 0.075;

/// How far apart two lines are, as a share of the text's size.
const LINE_HEIGHT: f32 = 1.15;

/// How much larger two lines have to make the text than one line to be
/// worth it.
const GAIN: f32 = 1.25;

/// A text with no number is cut anywhere only from this many letters, so
/// a short word stays whole.
const CUTTABLE_LENGTH: usize = 4;

/// How large the footnote numbers are and how far they rise above the
/// middle of the last line, as shares of the text's size, and the pixels
/// between the line and them.
const MARK_SHARE: f32 = 0.55;
const RISE_SHARE: f32 = 0.32;
const GAP: f32 = 1.0;

/// A line of a cell's text, written from `left` and centred up and down on
/// `middle`, in pixels of the square.
#[derive(Debug, Clone, PartialEq)]
pub struct Line {
    pub text: String,
    pub left: f32,
    pub middle: f32,
}

/// A cell's footnote numbers, `font` pixels big, written from `left` and
/// centred up and down on `middle`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Mark {
    pub font: f32,
    pub left: f32,
    pub middle: f32,
}

/// A cell's text as a 2D canvas writes it on a square: one or two lines
/// `font` pixels big, then its footnote numbers after the last line.
#[derive(Debug, Clone, PartialEq)]
pub struct Lettering {
    pub font: f32,
    pub lines: Vec<Line>,
    pub mark: Option<Mark>,
}

/// `text` and its footnote numbers `marks` on a square `side` pixels wide,
/// as the TypeScript engine's `fitLabel` and `labelTexture` write them. One
/// line, as large as the room inside the margins allows up to `PREFERRED`.
/// When that is smaller and two lines would make the text more than
/// `GAIN` times larger, two lines, cut where the wider one is narrowest.
/// `measure` gives how wide a text is in pixels at a font size: the
/// browser's `measureText`.
pub fn lettering(
    text: &str,
    marks: &str,
    side: f32,
    measure: impl Fn(&str, f32) -> f32,
) -> Lettering {
    let preferred = side * PREFERRED;
    let room = side * (1.0 - 2.0 * MARGIN);
    let wide = |text: &str| measure(text, preferred) / preferred;
    let mark_wide = if marks.is_empty() {
        0.0
    } else {
        wide(marks) * MARK_SHARE
    };
    let size_for = |widest: f32, lines: f32| {
        preferred
            .min(room / widest)
            .min(room / (lines * LINE_HEIGHT))
    };
    let one = size_for(wide(text) + mark_wide, 1.0);
    let split = (one < preferred && text.chars().count() >= 2)
        .then(|| {
            breakpoints(text)
                .into_iter()
                .filter_map(|cut| {
                    let (first, second) = halves(text, cut)?;
                    let widest = wide(&first).max(wide(&second) + mark_wide);
                    Some((widest, first, second))
                })
                .fold(
                    None,
                    |best: Option<(f32, String, String)>, next| match best {
                        Some(best) if best.0 <= next.0 => Some(best),
                        _ => Some(next),
                    },
                )
        })
        .flatten()
        .map(|(widest, first, second)| (size_for(widest, 2.0), vec![first, second]))
        .filter(|(two, _)| *two > one * GAIN);
    let (font, lines) = split.unwrap_or_else(|| (one, vec![text.to_owned()]));
    written(lines, marks, font, side, &measure)
}

/// Where `lines` and `marks` go on the square at `font`: each line
/// centred across with the numbers after the last, the lines centred up
/// and down together.
fn written(
    lines: Vec<String>,
    marks: &str,
    font: f32,
    side: f32,
    measure: &impl Fn(&str, f32) -> f32,
) -> Lettering {
    let height = font * LINE_HEIGHT;
    let count = lines.len();
    let top = side / 2.0 - height * count as f32 / 2.0 + height / 2.0;
    let mark_font = font * MARK_SHARE;
    let mark_wide = if marks.is_empty() {
        0.0
    } else {
        measure(marks, mark_font)
    };
    let mut mark = None;
    let lines = lines
        .into_iter()
        .enumerate()
        .map(|(index, text)| {
            let last = index + 1 == count && !marks.is_empty();
            let wide = measure(&text, font);
            let left = (side - wide - if last { mark_wide } else { 0.0 }) / 2.0;
            let middle = top + index as f32 * height;
            if last {
                mark = Some(Mark {
                    font: mark_font,
                    left: left + wide + GAP,
                    middle: middle - font * RISE_SHARE,
                });
            }
            Line { text, left, middle }
        })
        .collect();
    Lettering { font, lines, mark }
}

/// Whether a letter belongs to a figure.
fn numeric(letter: char) -> bool {
    letter.is_ascii_digit() || matches!(letter, '.' | ',' | '%')
}

/// Where `text` may be cut in two, as counts of letters before the cut. At
/// a space when it has one; otherwise between a number and what follows
/// it, or after a range's tilde. A text with a number and none of those
/// stays whole, so a figure is never torn. A text with no number may be
/// cut anywhere once it is `CUTTABLE_LENGTH` long.
fn breakpoints(text: &str) -> Vec<usize> {
    let letters: Vec<char> = text.chars().collect();
    let cuts = || {
        letters
            .windows(2)
            .enumerate()
            .map(|(before, pair)| (before + 1, pair))
    };
    let spaces: Vec<usize> = cuts()
        .filter(|(_, pair)| pair.contains(&' '))
        .map(|(cut, _)| cut)
        .collect();
    if !spaces.is_empty() {
        return spaces;
    }
    if !letters.iter().copied().any(numeric) {
        return if letters.len() >= CUTTABLE_LENGTH {
            cuts().map(|(cut, _)| cut).collect()
        } else {
            Vec::new()
        };
    }
    cuts()
        .filter(|(_, pair)| match pair {
            [before, after] => *before == '~' || numeric(*before) != numeric(*after),
            _ => false,
        })
        .map(|(cut, _)| cut)
        .collect()
}

/// `text` cut after `cut` letters, each half without the spaces at the
/// cut, or `None` when a half is left empty.
fn halves(text: &str, cut: usize) -> Option<(String, String)> {
    let first: String = text.chars().take(cut).collect();
    let second: String = text.chars().skip(cut).collect();
    let (first, second) = (first.trim_end(), second.trim_start());
    (!first.is_empty() && !second.is_empty()).then(|| (first.to_owned(), second.to_owned()))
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
