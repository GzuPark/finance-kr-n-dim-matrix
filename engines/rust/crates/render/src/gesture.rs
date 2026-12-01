/// How far one notch of a wheel in lines scrolls, in pixels, as browsers
/// scroll a page by a line.
const LINE_PIXELS: f32 = 16.0;

/// How much a pixel of wheel scroll zooms: each pixel scales the distance
/// by `e` to this power, so one 100-pixel notch zooms by about a fifth.
const ZOOM_PER_PIXEL: f32 = 0.002;

/// The pointers on a canvas, up to two, in the order they were pressed,
/// each where it was last seen in CSS pixels.
#[derive(Debug, Clone, Default)]
pub struct Gesture {
    pointers: Vec<(i32, [f32; 2])>,
}

/// What a pointer's movement does to the camera.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Change {
    /// One pointer dragged by (right, down) CSS pixels.
    Turn([f32; 2]),
    /// Two pointers pinched: the distance to the cube scales by this.
    Zoom(f32),
}

impl Gesture {
    /// Pointer `id` comes down at `at`. A pointer already down, whose going
    /// up was missed, starts again from `at`. A third pointer is left out.
    pub fn pressed(&mut self, id: i32, at: [f32; 2]) {
        if let Some((_, last)) = self.pointers.iter_mut().find(|(each, _)| *each == id) {
            *last = at;
        } else if self.pointers.len() < 2 {
            self.pointers.push((id, at));
        }
    }

    /// Whether a pointer is down on the canvas.
    pub fn holding(&self) -> bool {
        !self.pointers.is_empty()
    }

    /// Pointer `id` goes up or is cancelled. The other pointer, if any,
    /// carries on from where it is.
    pub fn released(&mut self, id: i32) {
        self.pointers.retain(|(each, _)| *each != id);
    }

    /// Pointer `id` moves to `at`: one pointer turns, two zoom by how much
    /// the gap between them shrinks. Spreading them apart comes closer. A
    /// pointer no longer `held` down, as a mouse whose button went up where
    /// its going up was missed, is let go and changes nothing.
    pub fn moved(&mut self, id: i32, at: [f32; 2], held: bool) -> Option<Change> {
        if !held {
            self.released(id);
            return None;
        }
        let gap_before = self.gap();
        let (_, last) = self.pointers.iter_mut().find(|(each, _)| *each == id)?;
        let [x, y] = *last;
        *last = at;
        match gap_before {
            None => Some(Change::Turn([at[0] - x, at[1] - y])),
            Some(before) => {
                let after = self.gap()?;
                (before > 0.0 && after > 0.0).then(|| Change::Zoom(before / after))
            }
        }
    }

    /// The distance between two pointers, when there are two.
    fn gap(&self) -> Option<f32> {
        let [(_, [ax, ay]), (_, [bx, by])] = self.pointers.as_slice() else {
            return None;
        };
        Some((ax - bx).hypot(ay - by))
    }
}

/// What a wheel's `deltaMode` counts in.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WheelUnit {
    Pixel,
    Line,
    Page,
}

/// The zoom of a wheel turned by `delta` (`deltaY`) in `unit` over a canvas
/// `height` CSS pixels high. Scrolling down, a positive delta, zooms out.
/// `None` when the wheel turned only sideways, which the page keeps for
/// scrolling.
pub fn wheel_zoom(delta: f32, unit: WheelUnit, height: f32) -> Option<f32> {
    if delta == 0.0 {
        return None;
    }
    let pixels = match unit {
        WheelUnit::Pixel => delta,
        WheelUnit::Line => delta * LINE_PIXELS,
        WheelUnit::Page => delta * height,
    };
    Some((pixels * ZOOM_PER_PIXEL).exp())
}

/// Whether a drag turns the cube: always, but in a head-on view (`facing`)
/// only once it is unlocked. Zooming and resetting the camera work either
/// way. DISPLAY.md "단면 분리".
pub fn can_turn(facing: bool, locked: bool) -> bool {
    !(facing && locked)
}
