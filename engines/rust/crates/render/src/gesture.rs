/// How far one notch of a wheel in lines scrolls, in pixels, as browsers
/// scroll a page by a line.
const LINE_PIXELS: f32 = 16.0;

/// How far one page of a wheel in pages scrolls, in pixels, as the
/// TypeScript engine's `OrbitControls` counts it.
const PAGE_PIXELS: f32 = 100.0;

/// How many times its scroll a pinch on a trackpad zooms, as
/// `OrbitControls` counts it. Browsers tell a pinch as a wheel with `ctrlKey`
/// and small deltas.
const PINCH_TIMES: f32 = 10.0;

/// How much 100 pixels of wheel scroll zoom in: the distance is multiplied
/// by this, as `OrbitControls` does at its `zoomSpeed` of 1.
const ZOOM_PER_100_PIXELS: f32 = 0.95;

/// What one pointer dragged alone does, as the TypeScript engine's
/// `OrbitControls` gives the left and the middle mouse button.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum Drag {
    /// Turns the camera around the cube: the left button, a pen, a finger.
    #[default]
    Turn,
    /// Zooms by how far it moves up or down: the middle button.
    Zoom,
}

/// A pointer down on the canvas: its id, where it was last seen in CSS
/// pixels, and what it drags alone.
#[derive(Debug, Clone, Copy)]
struct Held {
    id: i32,
    at: [f32; 2],
    drag: Drag,
}

/// The pointers on a canvas, up to two, in the order they were pressed.
#[derive(Debug, Clone, Default)]
pub struct Gesture {
    pointers: Vec<Held>,
}

/// What a pointer's movement does to the camera.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Change {
    /// One pointer dragged to turn by (right, down) CSS pixels.
    Turn([f32; 2]),
    /// Two pointers pinched, or one dragged to zoom: the distance to the
    /// cube scales by this.
    Zoom(f32),
}

impl Gesture {
    /// Pointer `id` comes down at `at` to `drag`. A pointer already down,
    /// whose going up was missed, starts again from `at` to `drag`. A third
    /// pointer is left out. Two pointers always zoom by their gap, whatever
    /// each was pressed to drag.
    pub fn pressed(&mut self, id: i32, at: [f32; 2], drag: Drag) {
        let held = Held { id, at, drag };
        if let Some(each) = self.pointers.iter_mut().find(|each| each.id == id) {
            *each = held;
        } else if self.pointers.len() < 2 {
            self.pointers.push(held);
        }
    }

    /// Whether a pointer is down on the canvas.
    pub fn holding(&self) -> bool {
        !self.pointers.is_empty()
    }

    /// Pointer `id` goes up or is cancelled. The other pointer, if any,
    /// carries on from where it is.
    pub fn released(&mut self, id: i32) {
        self.pointers.retain(|each| each.id != id);
    }

    /// Pointer `id` moves to `at`: one pointer turns or zooms, as it was
    /// pressed to, and two zoom by how much the gap between them
    /// shrinks. Spreading them apart comes closer. A pointer no longer
    /// `held` down, as a mouse whose button went up where its going up was
    /// missed, is let go and changes nothing.
    pub fn moved(&mut self, id: i32, at: [f32; 2], held: bool) -> Option<Change> {
        if !held {
            self.released(id);
            return None;
        }
        let gap_before = self.gap();
        let held = self.pointers.iter_mut().find(|each| each.id == id)?;
        let [x, y] = held.at;
        held.at = at;
        match (gap_before, held.drag) {
            (None, Drag::Turn) => Some(Change::Turn([at[0] - x, at[1] - y])),
            (None, Drag::Zoom) => zoom_of(at[1] - y).map(Change::Zoom),
            (Some(before), _) => {
                let after = self.gap()?;
                (before > 0.0 && after > 0.0).then(|| Change::Zoom(before / after))
            }
        }
    }

    /// The distance between two pointers, when there are two.
    fn gap(&self) -> Option<f32> {
        let [a, b] = self.pointers.as_slice() else {
            return None;
        };
        Some((a.at[0] - b.at[0]).hypot(a.at[1] - b.at[1]))
    }
}

/// How far a mouse or a pen may move between going down and coming up and
/// still tap, in CSS pixels. As the TypeScript engine's `CLICK_SLOP`.
const MOUSE_SLOP: f32 = 5.0;

/// The same for a finger, which rests less still. As `TOUCH_SLOP`.
const FINGER_SLOP: f32 = 10.0;

/// Where a pointer is, in CSS pixels, and whether it is a finger.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Press {
    pub pointer: i32,
    pub finger: bool,
    pub at: [f32; 2],
}

/// A press that may yet be a tap: the first pointer down, not moved past
/// its slop. Anything else makes it a drag or a pinch, which taps nothing.
#[derive(Debug, Clone, Default)]
pub struct Taps {
    down: Option<Press>,
}

impl Taps {
    /// A pointer goes down. Only the `first` pointer down may tap; another
    /// one makes the press a pinch.
    pub fn pressed(&mut self, press: Press, first: bool) {
        self.down = first.then_some(press);
    }

    /// A pointer moves. Past the slop of where it went down, it drags.
    pub fn moved(&mut self, press: Press) {
        if self.down.is_some_and(|down| !near(&down, &press)) {
            self.down = None;
        }
    }

    /// A pointer goes up. Where it taps, when it is the pointer that went
    /// down and it is still near where it did.
    pub fn released(&mut self, press: Press) -> Option<[f32; 2]> {
        let down = self.down.take()?;
        near(&down, &press).then_some(press.at)
    }

    /// The press ends without going up, as when the browser takes it.
    pub fn cancelled(&mut self) {
        self.down = None;
    }
}

/// Whether `now` is the pointer of `down`, within its slop of where it went
/// down.
fn near(down: &Press, now: &Press) -> bool {
    let slop = if down.finger { FINGER_SLOP } else { MOUSE_SLOP };
    let [x, y] = down.at;
    down.pointer == now.pointer && (now.at[0] - x).hypot(now.at[1] - y) < slop
}

/// What a wheel's `deltaMode` counts in.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WheelUnit {
    Pixel,
    Line,
    Page,
}

/// The zoom of a wheel turned by `delta` (`deltaY`) in `unit`, ten times as
/// much when it is a `pinch` on a trackpad. Scrolling down, a positive
/// delta, zooms out. `None` when the wheel turned only sideways, which the
/// page keeps for scrolling.
pub fn wheel_zoom(delta: f32, unit: WheelUnit, pinch: bool) -> Option<f32> {
    let pixels = match unit {
        WheelUnit::Pixel => delta,
        WheelUnit::Line => delta * LINE_PIXELS,
        WheelUnit::Page => delta * PAGE_PIXELS,
    };
    zoom_of(if pinch { pixels * PINCH_TIMES } else { pixels })
}

/// The zoom of `pixels` of wheel scroll or of a middle-button drag down,
/// as `OrbitControls` reckons both. Down, a positive count, zooms out.
/// `None` for no movement.
fn zoom_of(pixels: f32) -> Option<f32> {
    (pixels != 0.0).then(|| ZOOM_PER_100_PIXELS.powf(-pixels / 100.0))
}

/// Whether a drag turns the cube: always, but in a head-on view (`facing`)
/// only once it is unlocked. Zooming and resetting the camera work either
/// way. DISPLAY.md "단면 분리".
pub fn can_turn(facing: bool, locked: bool) -> bool {
    !(facing && locked)
}
