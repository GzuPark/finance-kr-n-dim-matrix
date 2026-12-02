//! The movement between one model and the next. It has no clock of its
//! own: every function takes the time, in milliseconds. RUST_ENGINE.md
//! "모델 사이의 움직임".

use std::collections::BTreeMap;

use matrix_view::Tone;

use crate::camera::{Bounds, Pose};
use crate::instances::FAINT;

/// How long a change of model takes, in milliseconds. DISPLAY.md "단면
/// 분리".
pub const DURATION: f64 = 450.0;

/// How long a change takes: none at all when the viewer's system asks for
/// reduced motion.
pub fn duration(reduced: bool) -> f64 {
    if reduced { 0.0 } else { DURATION }
}

/// A cell by its coordinates, the same in one model and the next.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct Key {
    pub account: String,
    pub product: Option<String>,
    pub metric: String,
}

/// A block as it is drawn: its centre in cells, its colour, and how opaque
/// it is, 1 solid and 0 not seen.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Shown {
    pub at: [f32; 3],
    pub tone: Tone,
    pub opacity: f32,
}

/// A cell's text on one face of its block, by the cell and the unit
/// direction the face looks. The same cell on another face is another
/// text: it faces another way and can have other footnote numbers.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct Spot {
    pub cell: Key,
    pub toward: [i32; 3],
}

/// The text of a cell as it is drawn on the face of its block: the cell's
/// centre in cells, the screen's up on the face, the colour of the
/// letters, and how opaque they are.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Letter {
    pub at: [f32; 3],
    pub up: [f32; 3],
    pub ink: [f32; 3],
    pub opacity: f32,
}

/// The name of a row or column beside one face, by the title of its axis,
/// its id, and the unit direction the face looks.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct Tag {
    pub axis: &'static str,
    pub id: String,
    pub toward: [i32; 3],
}

/// A name as it is drawn: the corners of its text in cells, lower left,
/// lower right, upper left and upper right, and how opaque it is.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Heading {
    pub corners: [[f32; 3]; 4],
    pub opacity: f32,
}

/// Everything a movement changes: the blocks and the texts by their cell,
/// the names of the rows and columns, the camera, and the frame.
#[derive(Debug, Clone, PartialEq)]
pub struct Picture {
    pub blocks: BTreeMap<Key, Shown>,
    pub pose: Pose,
    pub frame: Option<Bounds>,
    pub letters: BTreeMap<Spot, Letter>,
    pub headings: BTreeMap<Tag, Heading>,
}

/// A movement from one picture to another, from `start` for `duration`.
#[derive(Debug, Clone, PartialEq)]
pub struct Movement {
    pub from: Picture,
    pub to: Picture,
    pub start: f64,
    pub duration: f64,
    pub texts: Texts,
}

/// How the texts on the faces of the blocks and the names beside them go
/// in a movement. Those of `from` alone go at once either way.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Texts {
    /// They come in over the last part of a change of model, as the
    /// TypeScript engine's `textOpacity` brings them.
    Arrive,
    /// They stay whole while the camera alone faces the same slice again,
    /// as the TypeScript engine's lock does.
    Stay,
}

/// How much of the texts shows at `progress` of a movement, not eased:
/// none up to 0.7, then more until all at the end.
fn text_opacity(progress: f32) -> f32 {
    ((progress - 0.7) / 0.3).clamp(0.0, 1.0)
}

/// Slow at both ends, and half way at the middle.
pub fn ease(progress: f32) -> f32 {
    let t = progress.clamp(0.0, 1.0);
    if t < 0.5 {
        4.0 * t * t * t
    } else {
        1.0 - (2.0 - 2.0 * t).powi(3) / 2.0
    }
}

impl Movement {
    /// A change of model, whose texts arrive late.
    pub fn new(from: Picture, to: Picture, start: f64, duration: f64) -> Movement {
        Movement {
            from,
            to,
            start,
            duration,
            texts: Texts::Arrive,
        }
    }

    /// The camera facing the same slice again, whose texts stay whole.
    pub fn refacing(from: Picture, to: Picture, start: f64, duration: f64) -> Movement {
        Movement {
            texts: Texts::Stay,
            ..Movement::new(from, to, start, duration)
        }
    }

    /// Whether the movement is over at `now`. One that takes no time is
    /// over whenever it is asked, as TypeScript's `frameAt` takes it.
    pub fn done(&self, now: f64) -> bool {
        self.duration <= 0.0 || now - self.start >= self.duration
    }

    /// The picture at `now`. A cell's block in both pictures moves between
    /// its places. One only in `to` fades in at its place, and one only in
    /// `from` fades out at its own, so on the way it has those of both. The
    /// texts and names are those of `to`, moving from where they were in
    /// `from`, as opaque as `texts` says. A text on a block stays on it.
    /// Once over it is `to`.
    pub fn at(&self, now: f64) -> Picture {
        if self.done(now) {
            return self.to.clone();
        }
        let progress = ((now - self.start) / self.duration) as f32;
        let t = ease(progress);
        let shown = match self.texts {
            Texts::Arrive => text_opacity(progress),
            Texts::Stay => 1.0,
        };
        let blocks = crossing(&self.from.blocks, &self.to.blocks, t);
        // A text stays on its block, which may be on its way into or out of
        // a slice while the text fades.
        let letters = arriving(&self.from.letters, &self.to.letters, t, shown)
            .into_iter()
            .map(|(spot, letter)| {
                let at = blocks.get(&spot.cell).map_or(letter.at, |block| block.at);
                (spot, Letter { at, ..letter })
            })
            .collect();
        Picture {
            blocks,
            letters,
            headings: arriving(&self.from.headings, &self.to.headings, t, shown),
            pose: pose_between(&self.from.pose, &self.to.pose, t),
            frame: match (self.from.frame, self.to.frame) {
                (Some(from), Some(to)) => Some(Bounds {
                    low: mix_point(from.low, to.low, t),
                    high: mix_point(from.high, to.high, t),
                }),
                (_, to) => to,
            },
        }
    }

    /// A movement to `to` from `now` that starts from what this one shows
    /// then, so nothing jumps.
    pub fn toward(&self, to: Picture, now: f64, duration: f64) -> Movement {
        Movement {
            texts: self.texts,
            ..Movement::new(self.at(now), to, now, duration)
        }
    }
}

/// What fades in and out as it moves: a block, a text or a name.
trait Fading: Copy {
    /// On its way from `self` to `to`, as `to` looks but for its place and
    /// how opaque it is.
    fn between(&self, to: &Self, t: f32) -> Self;
    fn with_opacity(&self, opacity: f32) -> Self;
}

impl Fading for Shown {
    fn between(&self, to: &Shown, t: f32) -> Shown {
        Shown {
            at: mix_point(self.at, to.at, t),
            opacity: opacity_at(mix(fade_of(self.opacity), fade_of(to.opacity), t)),
            ..*to
        }
    }

    fn with_opacity(&self, opacity: f32) -> Shown {
        Shown { opacity, ..*self }
    }
}

impl Fading for Letter {
    fn between(&self, to: &Letter, t: f32) -> Letter {
        Letter {
            at: mix_point(self.at, to.at, t),
            opacity: mix(self.opacity, to.opacity, t),
            ..*to
        }
    }

    fn with_opacity(&self, opacity: f32) -> Letter {
        Letter { opacity, ..*self }
    }
}

impl Fading for Heading {
    fn between(&self, to: &Heading, t: f32) -> Heading {
        Heading {
            corners: std::array::from_fn(|i| {
                let at = |heading: &Heading| heading.corners.get(i).copied().unwrap_or_default();
                mix_point(at(self), at(to), t)
            }),
            opacity: mix(self.opacity, to.opacity, t),
        }
    }

    fn with_opacity(&self, opacity: f32) -> Heading {
        Heading { opacity, ..*self }
    }
}

/// Each of `from` and `to` by its key, `t` of the way: moving where in
/// both, fading in where only in `to` and out where only in `from`.
fn crossing<K: Ord + Clone, T: Fading>(
    from: &BTreeMap<K, T>,
    to: &BTreeMap<K, T>,
    t: f32,
) -> BTreeMap<K, T> {
    let mut crossed: BTreeMap<K, T> = to
        .iter()
        .map(|(key, to)| {
            let from = from.get(key).copied().unwrap_or(to.with_opacity(0.0));
            (key.clone(), from.between(to, t))
        })
        .collect();
    for (key, from) in from {
        crossed
            .entry(key.clone())
            .or_insert(from.between(&from.with_opacity(0.0), t));
    }
    crossed
}

/// How far a block opaque `opacity` has faded, as the TypeScript engine's
/// `fade` measures it: 0 solid, 1 faint and 2 not seen. A block fades
/// along this, so it goes through faint, as there.
fn fade_of(opacity: f32) -> f32 {
    if opacity >= FAINT {
        (1.0 - opacity) / (1.0 - FAINT)
    } else {
        2.0 - opacity / FAINT
    }
}

/// How opaque a block faded `fade` is: the TypeScript engine's
/// `opacityAt`, the other way from `fade_of`.
fn opacity_at(fade: f32) -> f32 {
    if fade <= 1.0 {
        1.0 + (FAINT - 1.0) * fade.max(0.0)
    } else {
        FAINT * (2.0 - fade).max(0.0)
    }
}

/// Each of `to` by its key, `t` of the way from where it was in `from`,
/// and `shown` opaque. Those only in `from` are gone.
fn arriving<K: Ord + Clone, T: Fading>(
    from: &BTreeMap<K, T>,
    to: &BTreeMap<K, T>,
    t: f32,
    shown: f32,
) -> BTreeMap<K, T> {
    to.iter()
        .map(|(key, to)| {
            let from = from.get(key).unwrap_or(to);
            (key.clone(), from.between(to, t).with_opacity(shown))
        })
        .collect()
}

/// The camera between two poses by its target, angles and distance, so it
/// keeps its distance instead of cutting through the cube, turning the
/// shorter way round.
fn pose_between(from: &Pose, to: &Pose, t: f32) -> Pose {
    let tau = std::f32::consts::TAU;
    let turn =
        (to.azimuth - from.azimuth + std::f32::consts::PI).rem_euclid(tau) - std::f32::consts::PI;
    Pose {
        target: mix_point(from.target, to.target, t),
        polar: mix(from.polar, to.polar, t),
        azimuth: (from.azimuth + turn * t).rem_euclid(tau),
        distance: mix(from.distance, to.distance, t),
    }
}

fn mix(a: f32, b: f32, t: f32) -> f32 {
    a + (b - a) * t
}

fn mix_point(a: [f32; 3], b: [f32; 3], t: f32) -> [f32; 3] {
    std::array::from_fn(|i| {
        mix(
            a.get(i).copied().unwrap_or(0.0),
            b.get(i).copied().unwrap_or(0.0),
            t,
        )
    })
}
