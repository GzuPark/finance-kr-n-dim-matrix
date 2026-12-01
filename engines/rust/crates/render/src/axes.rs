use crate::camera::Bounds;

/// How much a corner's place on the screen's left side counts, so that of
/// two corners equally near the camera, the left one wins.
const LEFT_WEIGHT: f32 = 0.05;

/// How much nearer another corner has to be before the axes move to it.
/// A small turn then never flips them back and forth. With `LEFT_WEIGHT`,
/// the same as the TypeScript engine's.
const HYSTERESIS: f32 = 0.2;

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
