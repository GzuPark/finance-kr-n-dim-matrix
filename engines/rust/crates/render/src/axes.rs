use crate::camera::Bounds;

/// How much a corner's place on the screen's left side counts, so that of
/// two corners equally near the camera, the left one wins.
const LEFT_WEIGHT: f32 = 0.05;

/// How much nearer another corner has to be before the axes move to it.
/// A small turn then never flips them back and forth. With `LEFT_WEIGHT`,
/// the same as the TypeScript engine's.
const HYSTERESIS: f32 = 0.2;

/// How opaque the frame's edges are: faint, so the twelve lines do not
/// crowd the blocks. DISPLAY.md "칸의 모양과 색".
const FRAME_ALPHA: f32 = 0.3;

/// How opaque a bar is at the corner and at its far end: brighter than the
/// frame, fading away from the corner.
const BAR_ALPHA: [f32; 2] = [1.0, 0.15];

/// Half the width of a bar, in cells.
pub const BAR_HALF_WIDTH: f32 = 0.05;

/// A corner of the frame, as which side of the frame it is on along each
/// axis: account (x), product (y), metric (z).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Corner {
    pub high: [bool; 3],
}

/// A line from one point to another, in cells.
pub type Line = [[f32; 3]; 2];

/// The twelve edges of the frame `bounds`.
pub fn edges(bounds: &Bounds) -> Vec<Line> {
    corners()
        .flat_map(|corner| {
            (0..3)
                .filter(move |&axis| !side(corner, axis))
                .map(move |axis| [place(bounds, corner), place(bounds, flipped(corner, axis))])
        })
        .collect()
}

/// The three bars from `corner` along the frame's edges, along the account,
/// product and metric axes in turn, each starting at the corner.
pub fn bars(bounds: &Bounds, corner: Corner) -> [Line; 3] {
    let at = place(bounds, corner);
    [0, 1, 2].map(|axis| [at, place(bounds, flipped(corner, axis))])
}

/// The corner the axes meet at, for a camera in the unit direction
/// `toward` from the cube whose screen's right is `right`: the one nearest
/// the camera, so its three bars lie on faces the camera sees. Of two
/// equally near, the one on the screen's left. `previous` stays unless
/// another corner is clearly nearer. DISPLAY.md "칸의 모양과 색".
pub fn choose_corner(toward: [f32; 3], right: [f32; 3], previous: Option<Corner>) -> Corner {
    let score = |corner: Corner| {
        let signs = [0, 1, 2].map(|axis| if side(corner, axis) { 1.0 } else { -1.0 });
        dot(signs, toward) - LEFT_WEIGHT * dot(signs, right)
    };
    let best = corners().fold(None, |best: Option<Corner>, corner| match best {
        Some(chosen) if score(chosen) >= score(corner) => Some(chosen),
        _ => Some(corner),
    });
    match (previous, best) {
        (Some(previous), Some(best)) if score(best) <= score(previous) + HYSTERESIS => previous,
        (_, Some(best)) => best,
        (previous, None) => previous.unwrap_or(Corner { high: [true; 3] }),
    }
}

/// A point of a stroke and its colour, alpha last.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Vertex {
    pub at: [f32; 3],
    pub color: [f32; 4],
}

/// What draws the frame and the bars: the frame as pairs of line ends, the
/// bars as triangles, six points a bar.
#[derive(Debug, Clone, PartialEq)]
pub struct Strokes {
    pub frame: Vec<Vertex>,
    pub bars: Vec<Vertex>,
}

/// The frame of `bounds` and the bars from `corner`, in `ink`, seen from
/// the unit direction `toward`. A bar is a band across the line of sight,
/// so it has a width a line cannot have in WebGL.
pub fn strokes(bounds: &Bounds, corner: Corner, toward: [f32; 3], ink: [f32; 3]) -> Strokes {
    let [r, g, b] = ink;
    let colored = |at: [f32; 3], alpha: f32| Vertex {
        at,
        color: [r, g, b, alpha],
    };
    let frame = edges(bounds)
        .into_iter()
        .flatten()
        .map(|at| colored(at, FRAME_ALPHA))
        .collect();
    let [near, far] = BAR_ALPHA;
    let bars = bars(bounds, corner)
        .into_iter()
        .flat_map(|line| {
            band(
                line,
                toward,
                BAR_HALF_WIDTH,
                [colored(line[0], near), colored(line[1], far)],
            )
        })
        .collect();
    Strokes { frame, bars }
}

/// A band `half` wide on each side along each of the twelve edges of
/// `bounds`, across the line of sight `toward`, in `color`: an outline
/// that needs no block inside it.
pub fn outlined(bounds: &Bounds, toward: [f32; 3], half: f32, color: [f32; 3]) -> Vec<Vertex> {
    let [r, g, b] = color;
    let colored = |at| Vertex {
        at,
        color: [r, g, b, 1.0],
    };
    edges(bounds)
        .into_iter()
        .flat_map(|line| band(line, toward, half, [colored(line[0]), colored(line[1])]))
        .collect()
}

/// Two triangles making a band `half` wide on each side of `line`, across
/// the line of sight `toward`, each end in the colour of `ends`.
fn band(line: Line, toward: [f32; 3], half: f32, ends: [Vertex; 2]) -> [Vertex; 6] {
    let [from, to] = ends;
    let side = across(line, toward).map(|c| c * half);
    let shift = |end: &Vertex, sign: f32| Vertex {
        at: std::array::from_fn(|i| at(end.at, i) + sign * at(side, i)),
        color: end.color,
    };
    let (a, b, c, d) = (
        shift(&from, 1.0),
        shift(&from, -1.0),
        shift(&to, 1.0),
        shift(&to, -1.0),
    );
    [a, b, c, c, b, d]
}

/// A unit direction across `line` and across the line of sight `toward`.
/// Looking straight along the line, any direction across it.
fn across([from, to]: Line, toward: [f32; 3]) -> [f32; 3] {
    let along: [f32; 3] = std::array::from_fn(|i| at(to, i) - at(from, i));
    [toward, [0.0, 1.0, 0.0], [1.0, 0.0, 0.0]]
        .into_iter()
        .map(|other| cross(along, other))
        .find(|side| dot(*side, *side) > 1e-6)
        .map_or([0.0; 3], |side| {
            let length = dot(side, side).sqrt();
            side.map(|c| c / length)
        })
}

fn cross(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    let [ax, ay, az] = a;
    let [bx, by, bz] = b;
    [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx]
}

fn at(point: [f32; 3], index: usize) -> f32 {
    point.get(index).copied().unwrap_or(0.0)
}

fn corners() -> impl Iterator<Item = Corner> {
    (0..8u8).map(|bits| Corner {
        high: [0, 1, 2].map(|axis| bits >> axis & 1 == 1),
    })
}

fn side(corner: Corner, axis: usize) -> bool {
    corner.high.get(axis).copied().unwrap_or(false)
}

fn flipped(corner: Corner, axis: usize) -> Corner {
    Corner {
        high: std::array::from_fn(|each| side(corner, each) != (each == axis)),
    }
}

fn place(bounds: &Bounds, corner: Corner) -> [f32; 3] {
    let [low, high] = [bounds.low, bounds.high];
    std::array::from_fn(|axis| {
        let end = if side(corner, axis) { high } else { low };
        end.get(axis).copied().unwrap_or(0.0)
    })
}

fn dot(a: [f32; 3], b: [f32; 3]) -> f32 {
    a.iter().zip(b).map(|(a, b)| a * b).sum()
}
