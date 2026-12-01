//! The movement between one model and the next. It has no clock of its
//! own: every function takes the time, in milliseconds. RUST_ENGINE.md
//! "모델 사이의 움직임".

use std::collections::BTreeMap;

use matrix_view::Tone;

use crate::camera::{Bounds, Pose};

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

/// Everything a movement changes: the blocks by their cell, the camera, and
/// the frame.
#[derive(Debug, Clone, PartialEq)]
pub struct Picture {
    pub blocks: BTreeMap<Key, Shown>,
    pub pose: Pose,
    pub frame: Option<Bounds>,
}

/// A movement from one picture to another, from `start` for `duration`.
#[derive(Debug, Clone, PartialEq)]
pub struct Movement {
    pub from: Picture,
    pub to: Picture,
    pub start: f64,
    pub duration: f64,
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
    pub fn new(from: Picture, to: Picture, start: f64, duration: f64) -> Movement {
        Movement {
            from,
            to,
            start,
            duration,
        }
    }

    /// Whether the movement is over at `now`. One that takes no time is
    /// over whenever it is asked, as TypeScript's `frameAt` takes it.
    pub fn done(&self, now: f64) -> bool {
        self.duration <= 0.0 || now - self.start >= self.duration
    }

    /// The picture at `now`. A cell in both pictures moves between its
    /// places. A cell only in `to` fades in at its place, and one only in
    /// `from` fades out at its own, so on the way it has the blocks of
    /// both. Once over it is `to`.
    pub fn at(&self, now: f64) -> Picture {
        if self.done(now) {
            return self.to.clone();
        }
        let t = ease(((now - self.start) / self.duration) as f32);
        let mut blocks: BTreeMap<Key, Shown> = self
            .to
            .blocks
            .iter()
            .map(|(key, to)| {
                let from = self.from.blocks.get(key).copied().unwrap_or(Shown {
                    opacity: 0.0,
                    ..*to
                });
                (key.clone(), between(&from, to, t))
            })
            .collect();
        for (key, from) in &self.from.blocks {
            blocks.entry(key.clone()).or_insert(Shown {
                opacity: mix(from.opacity, 0.0, t),
                ..*from
            });
        }
        Picture {
            blocks,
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
        Movement::new(self.at(now), to, now, duration)
    }
}

/// A block on its way from `from` to `to`, in the colour it goes to.
fn between(from: &Shown, to: &Shown, t: f32) -> Shown {
    Shown {
        at: mix_point(from.at, to.at, t),
        tone: to.tone,
        opacity: mix(from.opacity, to.opacity, t),
    }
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
