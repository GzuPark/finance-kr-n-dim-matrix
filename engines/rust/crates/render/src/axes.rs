use crate::camera::Bounds;
use crate::palette::AxesLook;

/// How much a corner's place on the screen's left side counts, so that of
/// two corners equally near the camera, the left one wins.
const LEFT_WEIGHT: f32 = 0.05;

/// How much nearer another corner has to be before the axes move to it.
/// A small turn then never flips them back and forth. With `LEFT_WEIGHT`,
/// the same as the TypeScript engine's.
const HYSTERESIS: f32 = 0.2;

/// How round the frame's edges are, and on how many sides: the TypeScript
/// engine's `EDGE_RADIUS` tube. RUST_ENGINE.md "틀과 축 막대".
const EDGE_RADIUS: f32 = 0.011;
const EDGE_SIDES: usize = 6;

/// How round a bar is, on how many sides, and in how many rings a round
/// end: the TypeScript engine's `CapsuleGeometry(0.03, length, 6, 14)`.
const BAR_RADIUS: f32 = 0.03;
const BAR_SIDES: usize = 14;
const BAR_END_RINGS: usize = 6;

/// How round the ball where the bars meet is, on how many sides and in how
/// many rings: the TypeScript engine's `SphereGeometry(0.065, 24, 16)`.
const JOINT_RADIUS: f32 = 0.065;
const JOINT_SIDES: usize = 24;
const JOINT_RINGS: usize = 16;

/// How far the glow round the ball reaches, and how bright its middle is:
/// the TypeScript engine's sprite 0.42 across, whose gradient starts at
/// half alpha. Its rings and sides are enough that the colour between
/// them, which WebGL draws in straight lines, follows the gradient.
const GLOW_RADIUS: f32 = 0.21;
const GLOW_ALPHA: f32 = 0.5;
const GLOW_RINGS: usize = 8;
const GLOW_SIDES: usize = 32;

/// How far the axes reach past the frame's corner: the ball's radius.
pub const REACH: f32 = JOINT_RADIUS;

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

/// A point of a lit surface: where it is, the unit direction its surface
/// faces, and its colour, alpha last.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Lit {
    pub at: [f32; 3],
    pub normal: [f32; 3],
    pub color: [f32; 4],
}

/// The twelve edges of `bounds` as tubes, in `ink` at `opacity`: triangles
/// whose points go anticlockwise seen from outside.
pub fn frame(bounds: &Bounds, ink: [f32; 3], opacity: f32) -> Vec<Vertex> {
    let [r, g, b] = ink;
    edges(bounds)
        .into_iter()
        .flat_map(|[from, to]| {
            let along = direction(from, to);
            lathe(along, &[(from, 0.0), (to, 0.0)], EDGE_RADIUS, EDGE_SIDES)
        })
        .map(|(at, _)| Vertex {
            at,
            color: [r, g, b, opacity],
        })
        .collect()
}

/// A bar along `line` in `ink`, round at both ends, fading from `look.near`
/// at the line's start to `look.far` at its end: triangles whose points go
/// anticlockwise seen from outside.
pub fn rod(line: Line, ink: [f32; 3], look: AxesLook) -> Vec<Lit> {
    let [from, to] = line;
    let along = direction(from, to);
    let length = dot(along, std::array::from_fn(|i| at(to, i) - at(from, i)));
    let quarter = std::f32::consts::FRAC_PI_2;
    let ring = |step: usize| quarter * step as f32 / BAR_END_RINGS as f32;
    let rings: Vec<([f32; 3], f32)> = (0..=BAR_END_RINGS)
        .map(|step| (from, ring(step) - quarter))
        .chain((0..=BAR_END_RINGS).map(|step| (to, ring(step))))
        .collect();
    let [r, g, b] = ink;
    lathe(along, &rings, BAR_RADIUS, BAR_SIDES)
        .into_iter()
        .map(|(point, normal)| {
            let past = dot(along, std::array::from_fn(|i| at(point, i) - at(from, i)));
            let share = (past / length).clamp(0.0, 1.0);
            Lit {
                at: point,
                normal,
                color: [r, g, b, look.near + (look.far - look.near) * share],
            }
        })
        .collect()
}

/// The ball where the bars meet, round `centre`, in `ink` at `opacity`.
pub fn joint(centre: [f32; 3], ink: [f32; 3], opacity: f32) -> Vec<Lit> {
    let half = std::f32::consts::FRAC_PI_2;
    let rings: Vec<([f32; 3], f32)> = (0..=JOINT_RINGS)
        .map(|step| {
            (
                centre,
                half * (2.0 * step as f32 / JOINT_RINGS as f32 - 1.0),
            )
        })
        .collect();
    let [r, g, b] = ink;
    lathe([0.0, 1.0, 0.0], &rings, JOINT_RADIUS, JOINT_SIDES)
        .into_iter()
        .map(|(at, normal)| Lit {
            at,
            normal,
            color: [r, g, b, opacity],
        })
        .collect()
}

/// The parts of the axes that stay while the frame and the corner do: the
/// frame's tubes, the three bars, the ball, and where the bars meet.
#[derive(Debug, Clone, PartialEq)]
pub struct Shapes {
    pub tubes: Vec<Vertex>,
    pub rods: Vec<Lit>,
    pub ball: Vec<Lit>,
    pub meet: [f32; 3],
}

/// The frame of `bounds` as tubes, and the bars from `corner` with the ball
/// where they meet, in `ink` as `look` says.
pub fn shapes(bounds: &Bounds, corner: Corner, ink: [f32; 3], look: AxesLook) -> Shapes {
    let lines = bars(bounds, corner);
    let [[meet, _], _, _] = lines;
    Shapes {
        tubes: frame(bounds, ink, look.frame),
        rods: lines
            .into_iter()
            .flat_map(|line| rod(line, ink, look))
            .collect(),
        ball: joint(meet, ink, look.near),
        meet,
    }
}

/// The glow round the ball at `centre`: a disc across the screen's `right`
/// and `up`, as triangles. Its colour is `ink` taken as linear, as the
/// TypeScript engine's canvas gradient takes it, and it fades to nothing at
/// its rim as that gradient does: colour and alpha in straight lines, so
/// the colour it adds falls with the square of the distance.
pub fn glow(centre: [f32; 3], right: [f32; 3], up: [f32; 3], ink: [f32; 3]) -> Vec<Vertex> {
    let color = ink.map(linear);
    let point = |ring: usize, side: usize| {
        let t = ring as f32 / GLOW_RINGS as f32;
        let turn = std::f32::consts::TAU * side as f32 / GLOW_SIDES as f32;
        let (sin, cos) = turn.sin_cos();
        let [r, g, b] = color.map(|c| c * (1.0 - t));
        Vertex {
            at: std::array::from_fn(|i| {
                at(centre, i) + GLOW_RADIUS * t * (cos * at(right, i) + sin * at(up, i))
            }),
            color: [r, g, b, GLOW_ALPHA * (1.0 - t)],
        }
    };
    (0..GLOW_RINGS)
        .flat_map(|ring| (0..GLOW_SIDES).map(move |side| (ring, side)))
        .flat_map(|(ring, side)| {
            let (a, b) = (point(ring, side), point(ring, side + 1));
            let (c, d) = (point(ring + 1, side), point(ring + 1, side + 1));
            [a, b, c, b, d, c]
        })
        .collect()
}

/// A surface turned round the unit direction `along`: at each of `rings`,
/// a ring `radius` from its centre, tilted by its angle towards `along`,
/// on `sides` sides. Each point with the unit direction it faces, as
/// triangles whose points go anticlockwise seen from outside.
fn lathe(
    along: [f32; 3],
    rings: &[([f32; 3], f32)],
    radius: f32,
    sides: usize,
) -> Vec<([f32; 3], [f32; 3])> {
    let first = across([[0.0; 3], along], not_along(along));
    let second = cross(along, first);
    let point = |(centre, tilt): ([f32; 3], f32), side: usize| {
        let turn = std::f32::consts::TAU * side as f32 / sides as f32;
        let (sin, cos) = turn.sin_cos();
        let normal: [f32; 3] = std::array::from_fn(|i| {
            tilt.cos() * (cos * at(first, i) + sin * at(second, i)) + tilt.sin() * at(along, i)
        });
        (
            std::array::from_fn(|i| at(centre, i) + radius * at(normal, i)),
            normal,
        )
    };
    rings
        .iter()
        .zip(rings.iter().skip(1))
        .flat_map(|(&near, &far)| {
            (0..sides).flat_map(move |side| {
                let (a, b) = (point(near, side), point(near, side + 1));
                let (c, d) = (point(far, side), point(far, side + 1));
                [a, b, c, b, d, c]
            })
        })
        .collect()
}

/// A direction not along `along`, for `across` to turn into one at right
/// angles to it.
fn not_along(along: [f32; 3]) -> [f32; 3] {
    if at(along, 0).abs() < 0.9 {
        [1.0, 0.0, 0.0]
    } else {
        [0.0, 1.0, 0.0]
    }
}

/// The unit direction from `from` to `to`.
fn direction(from: [f32; 3], to: [f32; 3]) -> [f32; 3] {
    let line: [f32; 3] = std::array::from_fn(|i| at(to, i) - at(from, i));
    let length = dot(line, line).sqrt();
    line.map(|c| c / length)
}

/// The linear value of an sRGB channel.
fn linear(channel: f32) -> f32 {
    if channel <= 0.04045 {
        channel / 12.92
    } else {
        ((channel + 0.055) / 1.055).powf(2.4)
    }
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
