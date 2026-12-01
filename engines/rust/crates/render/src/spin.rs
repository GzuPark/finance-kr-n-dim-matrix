/// How long the cube takes to turn once by itself, in seconds.
pub const TURN_SECONDS: f32 = 30.0;

/// The longest time one frame counts, in seconds. A tab hidden and shown
/// again gives one long gap, which would otherwise turn the cube at once.
pub const MAX_FRAME_SECONDS: f64 = 0.1;

/// The time of the last frame of turning by itself.
#[derive(Debug, Clone, Default)]
pub struct Spin {
    last: Option<f64>,
}

impl Spin {
    /// How far to turn, in radians, at a frame drawn at `now` milliseconds
    /// (`requestAnimationFrame`'s time): the time since the last frame,
    /// at most `MAX_FRAME_SECONDS`, at one turn per `TURN_SECONDS`. So the
    /// turn depends on the time, not on how many frames the screen shows.
    /// The first frame, and one from before the last, turn nothing.
    pub fn frame(&mut self, now: f64) -> f32 {
        let since = self.last.map_or(0.0, |last| (now - last) / 1000.0);
        self.last = Some(now);
        let seconds = since.clamp(0.0, MAX_FRAME_SECONDS) as f32;
        seconds / TURN_SECONDS * std::f32::consts::TAU
    }

    /// Stops turning, so turning again starts from its first frame.
    pub fn stop(&mut self) {
        self.last = None;
    }
}
