//! Where the axis titles go on the screen. Every length here is on the
//! screen in the unit of `Camera::seen`, and `unit` is how long a cell is
//! seen at the middle of the cube. RUST_ENGINE.md "축의 제목".

/// How far past the end of its bar a title starts, and how much farther
/// out it may be pushed to clear a block, in cells.
const GAP: f32 = 0.12;
const PUSH: f32 = 1.4;

/// How many tries the push is split into.
const PUSH_STEPS: u8 = 8;

/// The least room kept between two titles, in cells.
const CLEARANCE: f32 = 0.1;

/// A bar shorter than this on the screen, in cells, is seen end on.
const END_ON: f32 = 0.25;

/// A direction this much steeper than the other counts as along that axis;
/// anything between is a slant.
const SLANT: f32 = 2.0;

/// How high a title is, in cells seen at the middle of the cube. The three
/// titles are this high wherever they are, so they look the same size.
pub const TITLE_HEIGHT: f32 = 0.72;

/// How much of a label's height its letters and the room on each side of
/// them take. The room keeps the letters' edges off the label's.
const FONT_SHARE: f32 = 37.0 / 64.0;
const SIDE_SHARE: f32 = 6.0 / 64.0;

pub type Point = [f32; 2];

/// A title as a 2D canvas draws it: `width` and `height` in pixels, the
/// letters `font` pixels big starting `left` pixels in, centred up and
/// down.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Label {
    pub width: u32,
    pub height: u32,
    pub font: f32,
    pub left: f32,
}

/// The label of `text` `height` pixels high. `measure` gives how wide a
/// text is in pixels at a font size: the browser's `measureText`.
pub fn label(text: &str, height: f32, measure: impl Fn(&str, f32) -> f32) -> Label {
    let font = height * FONT_SHARE;
    let left = height * SIDE_SHARE;
    let width = measure(text, font) + 2.0 * left;
    Label {
        width: width.ceil().max(1.0) as u32,
        height: height.round().max(1.0) as u32,
        font,
        left,
    }
}

impl Label {
    /// How wide and high its title is on the screen, where a cell at the
    /// middle of the cube is `unit` long.
    pub fn size(&self, unit: f32) -> [f32; 2] {
        let height = TITLE_HEIGHT * unit;
        [height * self.width as f32 / self.height as f32, height]
    }
}

/// A box on the screen.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Area {
    pub low: Point,
    pub high: Point,
}

/// A block as the screen shows it.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Disc {
    pub centre: Point,
    pub radius: f32,
}

/// A title to place past the end `to` of the bar from `from`, `size` wide
/// and high on the screen.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Title {
    pub from: Point,
    pub to: Point,
    pub size: [f32; 2],
}

/// Where each of `titles` goes, in the same order: just past the end of its
/// bar, growing away from it on the screen, so it never lies over the bar.
/// The way out is the way the bar runs; for a bar seen end on, or one that
/// runs towards `middle` of the frame, it is away from `middle`. A title on
/// a block, or on a title placed before it, is pushed farther out, and
/// hidden (`None`) when no push clears it.
pub fn place(titles: &[Title], middle: Point, unit: f32, blocks: &[Disc]) -> Vec<Option<Area>> {
    let mut placed: Vec<Area> = Vec::new();
    titles
        .iter()
        .map(|title| {
            let way = outward(title, middle, END_ON * unit)?;
            let blocked = |area: &Area| {
                blocks.iter().any(|disc| touches(area, disc))
                    || placed
                        .iter()
                        .any(|other| near(area, other, CLEARANCE * unit))
            };
            let area = (0..=PUSH_STEPS)
                .map(|step| GAP * unit + PUSH * unit * f32::from(step) / f32::from(PUSH_STEPS))
                .map(|distance| area_at(title, way, distance))
                .find(|area| !blocked(area))?;
            placed.push(area);
            Some(area)
        })
        .collect()
}

/// The unit direction on the screen a title leaves the end of its bar by.
fn outward(title: &Title, middle: Point, shortest: f32) -> Option<Point> {
    let along = sub(title.to, title.from);
    let away = sub(title.to, middle);
    let leaves = dot(along, away) >= 0.0;
    if length(along) >= shortest && (leaves || length(away) == 0.0) {
        unit_of(along)
    } else {
        unit_of(away)
    }
}

/// The box of `title` `distance` past the end of its bar along `way`. Going
/// mostly sideways, its near side is held and it is centred up and down;
/// mostly up or down, its near edge is held and it is centred across; on a
/// slant, its near corner is held, so a wide title does not lie across the
/// bar.
fn area_at(title: &Title, way: Point, distance: f32) -> Area {
    let [dx, dy] = way;
    let held = |d: f32| if d >= 0.0 { 0.0 } else { 1.0 };
    let anchor = if dx.abs() >= dy.abs() * SLANT {
        [held(dx), 0.5]
    } else if dy.abs() >= dx.abs() * SLANT {
        [0.5, held(dy)]
    } else {
        [held(dx), held(dy)]
    };
    let pivot: Point = std::array::from_fn(|i| at(title.to, i) + at(way, i) * distance);
    let low: Point = std::array::from_fn(|i| at(pivot, i) - at(anchor, i) * at(title.size, i));
    Area {
        low,
        high: std::array::from_fn(|i| at(low, i) + at(title.size, i)),
    }
}

fn touches(area: &Area, disc: &Disc) -> bool {
    let near: Point =
        std::array::from_fn(|i| at(disc.centre, i).clamp(at(area.low, i), at(area.high, i)));
    length(sub(disc.centre, near)) <= disc.radius
}

/// Whether the boxes come within `margin` of each other.
fn near(a: &Area, b: &Area, margin: f32) -> bool {
    (0..2).all(|i| at(a.low, i) - margin <= at(b.high, i) && at(b.low, i) - margin <= at(a.high, i))
}

fn unit_of(v: Point) -> Option<Point> {
    let length = length(v);
    (length > 0.0).then(|| v.map(|c| c / length))
}

fn sub(a: Point, b: Point) -> Point {
    std::array::from_fn(|i| at(a, i) - at(b, i))
}

fn dot(a: Point, b: Point) -> f32 {
    at(a, 0) * at(b, 0) + at(a, 1) * at(b, 1)
}

fn length(v: Point) -> f32 {
    dot(v, v).sqrt()
}

fn at(v: Point, i: usize) -> f32 {
    v.get(i).copied().unwrap_or(0.0)
}
