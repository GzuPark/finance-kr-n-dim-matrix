use std::cell::RefCell;
use std::collections::BTreeMap;
use std::rc::Rc;

use matrix_engine::{HoverPoint, Scene, SceneEvent, SceneInput};
use wasm_bindgen::closure::Closure;
use wasm_bindgen::{JsCast, JsValue};
use web_sys::{
    AddEventListenerOptions, Event, EventTarget, HtmlCanvasElement, KeyboardEvent, PointerEvent,
    ResizeObserver, ResizeObserverBoxOptions, ResizeObserverEntry, ResizeObserverOptions,
    WheelEvent, Window,
};

use crate::appearance::{Appearance, Background, Theme};
use crate::axes::{self, Corner};
use crate::camera::{Bounds, Camera, Face};
use crate::fit::{self, Label};
use crate::gesture::{Change, Drag, Gesture, Press, Taps, WheelUnit, can_turn};
use crate::gl::{self, Among, Blend, Frame, Instanced, Sides, Text};
use crate::instances::Block;
use crate::light::Finish;
use crate::mesh::BLOCK;
use crate::motion::{self, Heading, Key, Letter, Movement, Picture, Shown, Spot, Tag};
use crate::spin::Spin;
use crate::text::Words;
use crate::{camera, canvas, gesture, instances, mesh, palette, pick, text};

/// How high an axis title is written, in CSS pixels before the pixel
/// ratio, so it stays sharp when it is seen larger than at the start.
const LABEL_HEIGHT: f64 = 64.0;

/// How the texts of a head-on view are read: the TypeScript engine's
/// `textureOf`, mipmapped by Three.js, at an anisotropy of 8.
const FRONT_SAMPLING: gl::Sampling = gl::Sampling::Mipmapped { anisotropy: 8.0 };

/// How wide the square a cell's text is written on is, in pixels at any
/// pixel ratio: the TypeScript engine's 280 pixels a cell over a block 0.8
/// wide.
const LETTERING_SIDE: u32 = 224;

/// How much bigger than its block the box the hover outlines is: the
/// TypeScript engine's `highlight.ts`.
const HOVER_GROW: f32 = 1.12;

/// How much bigger than a block the boxes the selected cell's outline
/// draws are: three lines close together, so it reads thicker than the
/// hover outline. The TypeScript engine's `selection.ts`.
const SELECTED_GROWS: [f32; 3] = [1.02, 1.04, 1.06];

/// What a scene tells of the pointer is told through. It is called once
/// nothing of the scene is borrowed, so it may call the engine again.
pub type Tell = Rc<dyn Fn(SceneEvent)>;

/// What is told whether the canvas is on the page, at each change of its
/// size: a canvas taken off the page is told as `false`, one hidden but on
/// it as `true`. A canvas that does not say counts as on the page.
pub type Placed = Rc<dyn Fn(bool)>;

/// Where a mouse rests on the canvas: in CSS pixels from the canvas's top
/// left, as it is told, and from its content box's, as the camera sees it.
#[derive(Debug, Clone, Copy)]
struct Pointer {
    at: [f32; 2],
    content: [f32; 2],
}

/// Why a canvas cannot be drawn on. RUST_ENGINE.md "렌더러" "3D를 쓸 수
/// 없음".
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Unavailable {
    /// The browser gives no WebGL2 context for the canvas, a lost one, or
    /// one that cannot make what drawing needs.
    WebGl2,
}

/// The scene drawn with WebGL2 on one canvas. Dropping it frees what it
/// drew with and stops following the canvas's size; the context stays with
/// the canvas, which the page owns.
pub struct WebGlScene {
    drawing: Rc<RefCell<Drawing>>,
    tell: Tell,
    /// Absent without a browser window, as in Node, or without
    /// `ResizeObserver`.
    _size: Option<SizeWatch>,
    /// Absent without a browser window, as in Node.
    _controls: Option<Controls>,
    /// What each frame of turning by itself runs. Absent without a browser
    /// window.
    _ticker: Option<Closure<dyn FnMut(f64)>>,
}

/// Turns and zooms the camera from the pointers and the wheel on the
/// canvas, until dropped. Dropping it takes the listeners off and gives the
/// canvas its `touch-action` back.
struct Controls {
    canvas: HtmlCanvasElement,
    /// Each listener, where it listens, and whether it is a key listener on
    /// the page, which listens in the capture phase.
    listeners: Vec<(EventTarget, &'static str, bool, Listener)>,
    /// The canvas's inline `touch-action` before.
    touch_action: String,
}

type Listener = Closure<dyn FnMut(Event)>;

/// Draws again whenever the canvas's size changes, until dropped. Dropping
/// it gives the canvas back as it was before.
struct SizeWatch {
    observer: ResizeObserver,
    drawing: Rc<RefCell<Drawing>>,
    _resized: Closure<dyn FnMut(js_sys::Array)>,
}

/// What a frame is drawn from: the canvas, what WebGL2 holds, and the last
/// picture applied, kept to draw again when the canvas's size changes.
struct Drawing {
    canvas: HtmlCanvasElement,
    /// What every frame is cleared to: the look's background.
    clear: [f32; 4],
    /// The fade and glow of a filled background. Absent for a transparent
    /// one, and where the context cannot make what it is drawn with, which
    /// leaves `clear`'s one colour.
    backdrop: Option<gl::Backdrop>,
    blocks: Instanced,
    strokes: gl::Strokes,
    /// Absent when the context cannot make what titles are drawn with; the
    /// cube, its frame and its bars are drawn without them.
    titles: Option<gl::Texts<usize>>,
    /// Absent when the context cannot make what the cells' texts are drawn
    /// with; the head-on view is drawn without them.
    letters: Option<gl::Texts<Spot>>,
    /// The cells' texts written in `letters`. A text the page could not
    /// write, or the context could not put in a texture, is not among them
    /// and is not drawn.
    lettered: BTreeMap<Spot, Words>,
    /// The texts of the last model applied, by their cell and face.
    settled_letters: BTreeMap<Spot, Letter>,
    /// Absent when the context cannot make what the names of the rows and
    /// columns are drawn with; the head-on view is drawn without them.
    names: Option<gl::Texts<Tag>>,
    /// The names written in `names`, with what each was written on. A name
    /// that could not be written is not among them and is not drawn.
    named: BTreeMap<Tag, (String, Label)>,
    /// The names of the rows and columns of the last model applied.
    settled_headings: BTreeMap<Tag, Heading>,
    /// The axis titles written in `titles` and the pixel ratio they were
    /// written at.
    written: (Vec<&'static str>, f64),
    /// What each title was written on, in the order of the axes. Empty
    /// where the page cannot write, as in Node.
    labels: Vec<Label>,
    /// The colour of the frame and the bars: the theme's ink.
    ink: [f32; 3],
    /// How opaque the frame and the bars are.
    look: palette::AxesLook,
    /// The tubes, the bars and the ball last drawn, with the frame and the
    /// corner they were made for.
    shapes: RefCell<Option<(Bounds, Corner, axes::Shapes)>>,
    /// How the glow round the ball where the bars meet goes onto the
    /// canvas: added to it on the dark theme, as the TypeScript engine's.
    glow: Blend,
    /// The colour of the selected cell's outline.
    selection: [f32; 3],
    /// The cell the model has selected, and where it is.
    selected: Option<(Key, [f32; 3])>,
    /// The corner the axes meet at, kept so a small turn does not move it.
    corner: Option<Corner>,
    /// The blocks of the last model applied, by their cell. With `camera`
    /// and `outline` they are the picture once nothing moves.
    settled: BTreeMap<Key, Shown>,
    /// The frame of the last model applied, in cells, when it has one.
    outline: Option<Bounds>,
    /// Whether a model has been applied: the first is shown at once.
    applied: bool,
    /// The movement from the model before to the last one, while it runs.
    movement: Option<Movement>,
    /// The time of the frame drawn, in milliseconds.
    now: f64,
    /// Whether `movement` has had its first frame. It takes its start from
    /// that frame's time, so it runs on the frames' clock from its first.
    started: bool,
    /// What the camera fits: `around` with room for the titles.
    bounds: Bounds,
    /// While a movement runs, `bounds` with the bounds before it, for the
    /// depth the camera sees.
    reach: Option<Bounds>,
    /// The face a head-on view looks at, with room for the names of its
    /// rows and columns, in that view only.
    face: Option<Face>,
    /// The slice the head-on view looks at, as the model gives it. It
    /// tells one face from another, whatever room the names take.
    focus: Option<matrix_view::Focus>,
    /// The names of the rows and columns of the last model applied, to
    /// place them again when they are written again.
    headers: Vec<matrix_view::Header>,
    /// Whether a drag leaves the head-on view faced.
    locked: bool,
    /// Where the camera was before the head-on view, and what it fitted
    /// then, to go back to after.
    before_face: Option<(Camera, Bounds)>,
    /// The frame and every cell, with a block or without, before the room
    /// for the titles.
    around: Bounds,
    camera: Camera,
    gesture: Gesture,
    /// Whether the Control key is down, as the last key or pointer event
    /// told, so a wheel with `ctrlKey` is not a pinch.
    control: bool,
    /// The canvas's content box in CSS pixels, padding left out, once the
    /// browser tells it.
    content: Option<[f32; 2]>,
    /// Whether the cube turns by itself, and the time of its frames.
    spinning: bool,
    /// Whether the canvas has a size to draw at. False once the browser
    /// tells it has none, as when it or a parent is hidden: a frame asked
    /// for there would draw what nobody sees. Without `ResizeObserver` it
    /// cannot be told and stays true.
    shown: bool,
    spin: Spin,
    /// The frame asked for and not yet run, by `requestAnimationFrame`'s id.
    /// Only a turning or moving cube asks for frames; a still one draws only
    /// when something changes.
    frame: Option<i32>,
    /// The function each frame calls: the ticker of `WebGlScene`.
    tick: Option<js_sys::Function>,
    /// The canvas's `width` and `height` before drawing sized them.
    attributes: [u32; 2],
    /// The sides held in CSS, each with its inline value before; `None`
    /// until the first size is known.
    pinned: Option<Vec<(&'static str, String)>>,
    /// Where a mouse with no button held rests on the canvas.
    pointer: Option<Pointer>,
    /// The canvas's padding in CSS pixels: left, top, right, bottom. Read
    /// when attached and on every new size, not on every move.
    padding: [f32; 4],
    /// The block the pointer rests on, lit and outlined.
    hovered: Option<Key>,
    /// A press that may yet be a tap.
    taps: Taps,
    /// What is to be told once nothing is borrowed, oldest first.
    told: Vec<SceneEvent>,
}

/// The scene of `canvas`, or why there is none. The outer `Err` is what the
/// canvas's `getContext` threw. Without a way to watch the canvas's size, a
/// browser without `ResizeObserver` or Node, it draws at the canvas's
/// attributes.
pub fn attach(
    canvas: &HtmlCanvasElement,
    appearance: Appearance,
    tell: Tell,
    placed: Placed,
) -> Result<Result<WebGlScene, Unavailable>, JsValue> {
    let mesh = mesh::block();
    let made = gl::context(canvas)?.and_then(|gl| {
        let blocks = Instanced::new(gl.clone(), &mesh)?;
        let strokes = gl::Strokes::new(gl.clone())?;
        let titles = gl::Texts::new(gl.clone(), gl::Sampling::Linear);
        let letters = gl::Texts::new(gl.clone(), FRONT_SAMPLING);
        let names = gl::Texts::new(gl.clone(), FRONT_SAMPLING);
        let backdrop = match appearance.background {
            Background::Filled => gl::Backdrop::new(gl, appearance.theme),
            Background::Transparent => None,
        };
        Some((blocks, strokes, titles, letters, names, backdrop))
    });
    let Some((blocks, strokes, titles, letters, names, backdrop)) = made else {
        return Ok(Err(Unavailable::WebGl2));
    };
    let bounds = camera::bounds(None, &[]);
    let drawing = Rc::new(RefCell::new(Drawing {
        canvas: canvas.clone(),
        clear: palette::clear(appearance),
        backdrop,
        ink: palette::ink(appearance.theme),
        look: palette::axes(appearance.theme),
        shapes: RefCell::new(None),
        glow: match appearance.theme {
            Theme::Dark => Blend::Add,
            Theme::Light => Blend::Over,
        },
        selection: palette::selected(appearance.theme),
        selected: None,
        strokes,
        titles,
        letters,
        lettered: BTreeMap::new(),
        settled_letters: BTreeMap::new(),
        names,
        named: BTreeMap::new(),
        settled_headings: BTreeMap::new(),
        written: (Vec::new(), 0.0),
        labels: Vec::new(),
        corner: None,
        camera: Camera::start(blocks.aspect(), &bounds),
        settled: BTreeMap::new(),
        outline: None,
        applied: false,
        movement: None,
        now: 0.0,
        started: false,
        blocks,
        bounds,
        reach: None,
        face: None,
        focus: None,
        headers: Vec::new(),
        locked: true,
        before_face: None,
        around: bounds,
        gesture: Gesture::default(),
        control: false,
        content: None,
        spinning: false,
        shown: true,
        spin: Spin::default(),
        frame: None,
        tick: None,
        attributes: [canvas.width(), canvas.height()],
        pinned: None,
        pointer: None,
        padding: padding(canvas),
        hovered: None,
        taps: Taps::default(),
        told: Vec::new(),
    }));
    let window = web_sys::window();
    let size = window
        .as_ref()
        .and_then(|_| SizeWatch::new(canvas, &drawing, &tell, placed).ok());
    let controls = window
        .as_ref()
        .and_then(|_| Controls::new(canvas, &drawing, &tell).ok());
    let ticker = window.map(|_| {
        let ticked = Rc::clone(&drawing);
        let tell = Rc::clone(&tell);
        Closure::<dyn FnMut(f64)>::new(move |now: f64| {
            ticked.borrow_mut().ticked(now);
            tell_all(&ticked, &tell);
        })
    });
    drawing.borrow_mut().tick = ticker
        .as_ref()
        .map(|ticker| ticker.as_ref().unchecked_ref::<js_sys::Function>().clone());
    Ok(Ok(WebGlScene {
        drawing,
        tell,
        _size: size,
        _controls: controls,
        _ticker: ticker,
    }))
}

impl SizeWatch {
    /// Watches the size of `canvas` and draws `drawing` again at each new
    /// size. The browser tells the first size soon after `observe`, and
    /// tells a hidden canvas's once it shows. The canvas is watched in
    /// screen pixels where the browser can, so a change of pixel ratio
    /// alone, as from zooming or moving to another screen, is told too.
    fn new(
        canvas: &HtmlCanvasElement,
        drawing: &Rc<RefCell<Drawing>>,
        tell: &Tell,
        placed: Placed,
    ) -> Result<SizeWatch, JsValue> {
        let watched = Rc::clone(drawing);
        let drawing = Rc::clone(drawing);
        let tell = Rc::clone(tell);
        let page = canvas.clone();
        let resized = Closure::<dyn FnMut(js_sys::Array)>::new(move |entries: js_sys::Array| {
            let connected = js_sys::Reflect::get(&page, &JsValue::from_str("isConnected"));
            placed(connected.ok().and_then(|on| on.as_bool()).unwrap_or(true));
            if let Some(entry) = entries.iter().last() {
                drawing.borrow_mut().resize(entry.unchecked_ref());
                tell_all(&drawing, &tell);
            }
        });
        let observer = ResizeObserver::new(resized.as_ref().unchecked_ref())?;
        let options = ResizeObserverOptions::new();
        options.set_box(ResizeObserverBoxOptions::DevicePixelContentBox);
        let observe: js_sys::Function =
            js_sys::Reflect::get(&observer, &JsValue::from_str("observe"))?.unchecked_into();
        if observe.call2(&observer, canvas, &options).is_err() {
            observer.observe(canvas);
        }
        Ok(SizeWatch {
            observer,
            drawing: watched,
            _resized: resized,
        })
    }
}

impl Drop for SizeWatch {
    fn drop(&mut self) {
        self.observer.disconnect();
        self.drawing.borrow_mut().give_back();
    }
}

impl Controls {
    /// Listens on `canvas` for the pointers and the wheel. The canvas takes
    /// every touch for itself (`touch-action: none`), so a finger on it
    /// turns the cube instead of scrolling the page, and the wheel over it
    /// zooms instead of scrolling. The page scrolls from outside the canvas.
    fn new(
        canvas: &HtmlCanvasElement,
        drawing: &Rc<RefCell<Drawing>>,
        tell: &Tell,
    ) -> Result<Controls, JsValue> {
        type Handler = fn(&mut Drawing, &Event);
        let handlers: [(&'static str, Handler); 8] = [
            ("pointerdown", |drawing, event| {
                drawing.pressed(event.unchecked_ref())
            }),
            ("pointermove", |drawing, event| {
                drawing.pointer_moved(event.unchecked_ref())
            }),
            ("pointerup", |drawing, event| {
                drawing.released(event.unchecked_ref())
            }),
            ("pointercancel", |drawing, event| {
                drawing.cancelled(event.unchecked_ref())
            }),
            ("lostpointercapture", |drawing, event| {
                drawing.cancelled(event.unchecked_ref())
            }),
            ("wheel", |drawing, event| {
                drawing.wheeled(event.unchecked_ref())
            }),
            ("pointerleave", |drawing, _| drawing.unpointed()),
            // The right button does nothing, as in `OrbitControls`, and
            // opens no menu over the cube.
            ("contextmenu", |_, event| event.prevent_default()),
        ];
        // Whether the Control key is really down, which a pinch on a
        // trackpad only pretends, heard first on the whole page as
        // `OrbitControls` hears it.
        let keys: [(&'static str, Handler); 2] = [
            ("keydown", |drawing, event| {
                drawing.keyed(event.unchecked_ref())
            }),
            ("keyup", |drawing, event| {
                drawing.keyed(event.unchecked_ref())
            }),
        ];
        let page = canvas.owner_document().map(EventTarget::from);
        let on_canvas = handlers
            .into_iter()
            .map(|(name, handle)| (EventTarget::from(canvas.clone()), name, false, handle));
        let on_page = page.into_iter().flat_map(|page| {
            keys.into_iter()
                .map(move |(name, handle)| (page.clone(), name, true, handle))
        });
        let mut controls = Controls {
            canvas: canvas.clone(),
            listeners: Vec::new(),
            touch_action: canvas
                .style()
                .get_property_value("touch-action")
                .unwrap_or_default(),
        };
        // A key on the page only notes Control: it holds no key up, tells
        // no listener, and leaves the drawing alone while it is busy.
        for (target, name, page, handle) in on_canvas.chain(on_page) {
            let drawing = Rc::clone(drawing);
            let tell = Rc::clone(tell);
            let listener = Listener::new(move |event: Event| {
                if !page {
                    handle(&mut drawing.borrow_mut(), &event);
                    tell_all(&drawing, &tell);
                } else if let Ok(mut drawing) = drawing.try_borrow_mut() {
                    handle(&mut drawing, &event);
                }
            });
            let options = AddEventListenerOptions::new();
            options.set_passive(page);
            options.set_capture(page);
            target.add_event_listener_with_callback_and_add_event_listener_options(
                name,
                listener.as_ref().unchecked_ref(),
                &options,
            )?;
            controls.listeners.push((target, name, page, listener));
        }
        canvas.style().set_property("touch-action", "none")?;
        Ok(controls)
    }
}

impl Drop for Controls {
    fn drop(&mut self) {
        for (target, name, page, listener) in &self.listeners {
            let _ = target.remove_event_listener_with_callback_and_bool(
                name,
                listener.as_ref().unchecked_ref(),
                *page,
            );
        }
        let style = self.canvas.style();
        if self.touch_action.is_empty() {
            let _ = style.remove_property("touch-action");
        } else {
            let _ = style.set_property("touch-action", &self.touch_action);
        }
    }
}

impl Drawing {
    /// A pointer comes down: the primary button of a mouse, a pen, or a
    /// finger turns, and the middle button zooms, as `OrbitControls` does.
    /// The canvas keeps its moves even off the canvas, and the page does
    /// not start a selection, move the focus, or scroll by itself.
    fn pressed(&mut self, event: &PointerEvent) {
        self.unpointed();
        let drag = match event.button() {
            0 => Drag::Turn,
            1 => Drag::Zoom,
            _ => {
                self.taps.cancelled();
                return;
            }
        };
        event.prevent_default();
        let _ = self.canvas.set_pointer_capture(event.pointer_id());
        if drag == Drag::Turn {
            // Only the first pointer down, on a cube at rest, may tap.
            let first = !self.gesture.holding() && self.movement.is_none();
            self.taps.pressed(self.press_of(event), first);
        } else {
            self.taps.cancelled();
        }
        // With a key held the left button would move the cube sideways,
        // which `OrbitControls` keeps off, so it drags nothing, not even
        // from where a press of it whose going up was missed was. It still
        // taps.
        let keyed = event.ctrl_key() || event.meta_key() || event.shift_key();
        if drag == Drag::Turn && keyed {
            self.gesture.released(event.pointer_id());
        } else {
            self.gesture
                .pressed(event.pointer_id(), client(event), drag);
        }
    }

    /// A pointer goes up: a tap picks what it is on, and a mouse or a pen
    /// hovers what it rests on again.
    fn released(&mut self, event: &PointerEvent) {
        self.gesture.released(event.pointer_id());
        self.rested(event);
        if event.button() != 0 {
            return;
        }
        let Some(at) = self.taps.released(self.press_of(event)) else {
            return;
        };
        // The padding shows nothing of the cube, so a tap there picks
        // nothing and clears nothing.
        let inside = self.content_size().is_some_and(|[width, height]| {
            (0.0..=width).contains(&at[0]) && (0.0..=height).contains(&at[1])
        });
        if !inside {
            return;
        }
        let picked = match self.pointed(at) {
            Some(pick::Hit::Block(key)) => Some(cell_of(&key)),
            Some(pick::Hit::Faint) => return,
            None => None,
        };
        self.told.push(SceneEvent::Pick(picked));
    }

    /// A pointer the browser took, or whose capture was lost, taps nothing.
    fn cancelled(&mut self, event: &PointerEvent) {
        self.gesture.released(event.pointer_id());
        self.taps.cancelled();
    }

    /// Where `event` is as a press: in CSS pixels from the content box's
    /// top left, as the camera sees the canvas.
    fn press_of(&self, event: &PointerEvent) -> Press {
        Press {
            pointer: event.pointer_id(),
            finger: event.pointer_type() == "touch",
            at: self.pointer_of(event).content,
        }
    }

    fn pointer_moved(&mut self, event: &PointerEvent) {
        // A `keyup` of Control the page missed, as when it went to another
        // window, would keep a pinch counted as a wheel.
        self.control = event.ctrl_key();
        self.taps.moved(self.press_of(event));
        self.rested(event);
        // A mouse moves with no button down after a release the canvas
        // missed. With any button still down, as after a chord, the drag
        // goes on, as `OrbitControls` ends it only when the last goes up.
        let held = event.pointer_type() != "mouse" || event.buttons() != 0;
        let Some(change) = self.gesture.moved(event.pointer_id(), client(event), held) else {
            return;
        };
        if matches!(change, Change::Turn(_)) && !can_turn(self.face.is_some(), self.locked) {
            return;
        }
        self.settle();
        self.camera = match change {
            Change::Turn(by) => self.camera.dragged(by, self.drag_height()),
            Change::Zoom(factor) => self.camera.zoomed(
                factor,
                self.blocks.aspect(),
                &self.bounds,
                self.face.as_ref(),
            ),
        };
        self.draw();
    }

    /// A key goes down or up: whether Control is down now.
    fn keyed(&mut self, event: &KeyboardEvent) {
        self.control = event.ctrl_key();
    }

    /// The wheel zooms, and the page does not scroll under it. A wheel
    /// turned only sideways is left to the page, and so is any wheel while
    /// a mouse drags, as `OrbitControls` leaves it. A wheel with no button
    /// held zooms even if a finger's going up was missed.
    fn wheeled(&mut self, event: &WheelEvent) {
        if self.gesture.holding() && event.buttons() != 0 {
            return;
        }
        let unit = match event.delta_mode() {
            WheelEvent::DOM_DELTA_LINE => WheelUnit::Line,
            WheelEvent::DOM_DELTA_PAGE => WheelUnit::Page,
            _ => WheelUnit::Pixel,
        };
        let Some(factor) = gesture::wheel_zoom(
            event.delta_y() as f32,
            unit,
            event.ctrl_key() && !self.control,
        ) else {
            return;
        };
        event.prevent_default();
        // A press zoomed during is not a tap.
        self.taps.cancelled();
        self.settle();
        self.camera = self.camera.zoomed(
            factor,
            self.blocks.aspect(),
            &self.bounds,
            self.face.as_ref(),
        );
        self.draw();
    }

    /// Sizes the drawing buffer to the canvas's content box, as `entry`
    /// tells it, at the screen's pixel ratio, then draws. A canvas without
    /// width or height, as a hidden one, is left as it is.
    fn resize(&mut self, entry: &ResizeObserverEntry) {
        let window = web_sys::window();
        let ratio = window.as_ref().map_or(1.0, Window::device_pixel_ratio);
        let content = entry.content_rect();
        let css = [content.width(), content.height()];
        let Some([width, height]) = canvas::drawing_size(css, device_pixels(entry), ratio) else {
            self.shown = false;
            return;
        };
        self.shown = true;
        self.content = Some(css.map(|side| side as f32));
        self.padding = padding(&self.canvas);
        if self.pinned.is_none() {
            self.pinned = Some(
                window
                    .as_ref()
                    .map(|window| pin_unstyled_size(window, &self.canvas))
                    .unwrap_or_default(),
            );
        }
        if self.canvas.width() != width {
            self.canvas.set_width(width);
        }
        if self.canvas.height() != height {
            self.canvas.set_height(height);
        }
        let texts = self.written.0.clone();
        self.write_titles(texts);
        let words = self.lettered.clone();
        self.write_letters(words);
        // Titles written at a new pixel ratio can measure a little wider or
        // narrower, and the start and a refit take their room from them.
        self.bounds = self.fitted();
        let aspect = self.blocks.aspect();
        self.camera = match self.face {
            Some(face) if !self.camera.moved => Camera::facing(aspect, &face),
            Some(_) => self.camera,
            None => self.camera.resized(aspect, &self.bounds),
        };
        // A movement goes on, to where the camera is fitted now.
        if let Some(movement) = &mut self.movement {
            movement.to.pose = self.camera.pose;
        }
        let bounds = self.bounds;
        self.reach = self
            .reach
            .map(|reach| reach.including(&[bounds.low, bounds.high]));
        self.draw();
        self.ask_for_frame();
    }

    /// Starts or stops turning by itself. Turning asks for a frame; stopping
    /// cancels the one asked for unless the cube is moving, so no frame runs
    /// while it is still.
    fn set_spinning(&mut self, on: bool) {
        self.spinning = on;
        if on {
            self.ask_for_frame();
        } else {
            if self.movement.is_none() {
                self.cancel_frame();
            }
            self.spin.stop();
        }
    }

    fn cancel_frame(&mut self) {
        if let (Some(id), Some(window)) = (self.frame.take(), web_sys::window()) {
            let _ = window.cancel_animation_frame(id);
        }
    }

    /// Ends the movement that runs, if one does, where it was going. The
    /// texts that faded out on the way are freed.
    fn settle(&mut self) {
        self.movement = None;
        self.reach = None;
        let settled = &self.settled_letters;
        self.lettered.retain(|spot, _| settled.contains_key(spot));
        if let Some(letters) = &mut self.letters {
            letters.keep(|spot| settled.contains_key(spot));
        }
        let settled = &self.settled_headings;
        self.named.retain(|tag, _| settled.contains_key(tag));
        if let Some(names) = &mut self.names {
            names.keep(|tag| settled.contains_key(tag));
        }
    }

    /// Asks for a frame while the cube turns by itself or moves.
    fn ask_for_frame(&mut self) {
        if self.frame.is_some() || !(self.spinning || self.movement.is_some()) {
            return;
        }
        let (Some(window), Some(tick)) = (web_sys::window(), &self.tick) else {
            return;
        };
        self.frame = window.request_animation_frame(tick).ok();
    }

    /// A frame at `now` milliseconds: moves the cube on, or turns it by
    /// the time since the last frame, draws, and asks for the next. A cube
    /// moving or held by a pointer does not turn.
    fn ticked(&mut self, now: f64) {
        self.frame = None;
        self.now = now;
        if let Some(movement) = &mut self.movement
            && !self.started
        {
            movement.start = now;
            self.started = true;
        }
        if !self.spinning && self.movement.is_none() {
            return;
        }
        if !self.shown {
            // It asks again once it has a size, starting from a still frame.
            self.spin.stop();
            self.settle();
            return;
        }
        // The time runs on while the cube rests from turning, so going on
        // does not make up for it at once.
        let angle = if self.spinning {
            self.spin.frame(now)
        } else {
            0.0
        };
        if let Some(movement) = &self.movement {
            if movement.done(now) {
                self.settle();
            }
            self.draw();
        } else if !self.gesture.holding() {
            self.camera = self.camera.spun(angle);
            self.draw();
        }
        self.ask_for_frame();
    }

    /// How high the canvas is in CSS pixels, padding in: what a drag
    /// measures against, as `OrbitControls` measures `clientHeight`. Before
    /// the browser tells the content box, the canvas's `clientHeight`.
    fn drag_height(&self) -> f32 {
        let [_, top, _, bottom] = self.padding;
        self.content
            .map_or(self.canvas.client_height() as f32, |[_, height]| {
                height + top + bottom
            })
    }

    /// Puts back the canvas's attributes and the inline sizes `resize` set.
    fn give_back(&mut self) {
        let [width, height] = self.attributes;
        self.canvas.set_width(width);
        self.canvas.set_height(height);
        let style = self.canvas.style();
        for (side, before) in self.pinned.take().unwrap_or_default() {
            if before.is_empty() {
                let _ = style.remove_property(side);
            } else {
                let _ = style.set_property(side, &before);
            }
        }
    }

    /// Writes `texts` for the axis titles at the screen's pixel ratio, up
    /// to the ratio drawn at, unless they are written so already.
    fn write_titles(&mut self, texts: Vec<&'static str>) {
        let window = web_sys::window();
        let ratio = pixel_ratio(window.as_ref());
        if self.written == (texts.clone(), ratio) {
            return;
        }
        let written: Vec<text::Written> = window
            .filter(|_| self.titles.is_some())
            .and_then(|window| window.document())
            .and_then(|document| {
                texts
                    .iter()
                    .map(|title| text::write(&document, title, (LABEL_HEIGHT * ratio) as f32))
                    .collect()
            })
            .unwrap_or_default();
        // A title without a texture is not drawn, so it keeps no room; nor
        // does any after it.
        let kept = self.titles.as_mut().map_or(0, |titles| {
            titles.keep(|_| false);
            written
                .iter()
                .enumerate()
                .take_while(|(index, title)| titles.put(*index, &title.canvas))
                .count()
        });
        self.labels = written.iter().take(kept).map(|w| w.label).collect();
        self.written = (texts, ratio);
    }

    /// Writes the cells' texts `words`, and frees the texts not among them.
    /// A text written already is kept as it is. One that cannot be written
    /// is left out alone, and tried again next time.
    fn write_letters(&mut self, words: BTreeMap<Spot, Words>) {
        let before = std::mem::take(&mut self.lettered);
        if before == words {
            self.lettered = before;
            return;
        }
        let document = web_sys::window().and_then(|window| window.document());
        let mut written = BTreeMap::new();
        if let Some(letters) = &mut self.letters {
            for (spot, said) in words {
                let kept = before.get(&spot) == Some(&said);
                let put = kept
                    || document
                        .as_ref()
                        .and_then(|document| text::write_cell(document, &said, LETTERING_SIDE))
                        .is_some_and(|canvas| letters.put(spot.clone(), &canvas));
                if put {
                    written.insert(spot, said);
                }
            }
            letters.keep(|spot| written.contains_key(spot));
        }
        self.lettered = written;
    }

    /// Writes the names of the rows and columns `names`, and frees the names
    /// not among them. A name written already is kept as it is. One that cannot be
    /// written is left out alone, and tried again next time.
    fn write_names(&mut self, names: BTreeMap<Tag, String>) {
        let before = std::mem::take(&mut self.named);
        let document = web_sys::window().and_then(|window| window.document());
        let mut written = BTreeMap::new();
        if let Some(texts) = &mut self.names {
            for (tag, name) in names {
                let kept = before
                    .get(&tag)
                    .filter(|(was, _)| *was == name)
                    .map(|(_, label)| *label);
                let label = kept.or_else(|| {
                    let new = text::write_name(document.as_ref()?, &name)?;
                    texts.put(tag.clone(), &new.canvas).then_some(new.label)
                });
                if let Some(label) = label {
                    written.insert(tag, (name, label));
                }
            }
            texts.keep(|tag| written.contains_key(tag));
        }
        self.named = written;
    }

    /// Places the names written of the rows and columns of the head-on view
    /// beside its face, and gives the face room for them: the view takes
    /// them in, and its middle moves toward them.
    fn place_names(&mut self) {
        let Some(focus) = self.focus else {
            self.face = None;
            self.settled_headings = BTreeMap::new();
            return;
        };
        let face = Face {
            bounds: Bounds {
                low: focus.low().map(|at| cells(at) - 0.5),
                high: focus.high().map(|at| cells(at) + 0.5),
            },
            toward: focus.toward().map(|c| c as f32),
            up: focus.up().map(|c| c as f32),
        };
        let headings = heading(&face, focus.toward(), &self.headers, &self.named);
        let corners: Vec<[f32; 3]> = headings
            .values()
            .flat_map(|heading| heading.corners)
            .collect();
        self.face = Some(Face {
            bounds: face.bounds.including(&corners),
            ..face
        });
        self.settled_headings = headings;
    }

    /// What the camera fits: the frame and every cell, with a block or
    /// without, with room for the titles as the start sees them. In a head-on view, the whole face: it
    /// reaches past its blocks where its cells are empty, and the camera is
    /// fitted to all of it, so zooming takes it in too.
    fn fitted(&self) -> Bounds {
        let room = self
            .outline
            .map_or_else(Vec::new, |frame| fit::room(&frame, &self.labels));
        let face = self
            .face
            .map_or_else(Vec::new, |face| vec![face.bounds.low, face.bounds.high]);
        self.around.including(&room).including(&face)
    }

    /// A mouse or a pen with no button held hovers the block it rests on,
    /// as the TypeScript engine's `hover.ts`; a finger or a held pointer
    /// hovers nothing.
    fn rested(&mut self, event: &PointerEvent) {
        if event.pointer_type() != "touch" && event.buttons() == 0 {
            self.pointer = Some(self.pointer_of(event));
            if self.hover(true) {
                self.draw();
            }
        } else {
            self.unpointed();
        }
    }

    /// The pointer is off the canvas, held down, or a finger: no block is
    /// hovered.
    fn unpointed(&mut self) {
        self.pointer = None;
        if self.hover(false) {
            self.draw();
        }
    }

    /// Where `event` is, as a mouse resting on the canvas.
    fn pointer_of(&self, event: &PointerEvent) -> Pointer {
        let [x, y] = [event.offset_x(), event.offset_y()].map(|c| c as f32);
        let [left, top, ..] = self.padding;
        Pointer {
            at: [
                x + self.canvas.client_left() as f32,
                y + self.canvas.client_top() as f32,
            ],
            content: [x - left, y - top],
        }
    }

    /// Finds the block under the pointer again, and keeps what to tell: a
    /// block under the pointer when it `moved` or the block changed, and
    /// none once it left a block. No block is hovered while the cubes
    /// move. Gives whether the block changed, for the caller to draw.
    fn hover(&mut self, moved: bool) -> bool {
        let next = match (self.pointer, &self.movement) {
            (Some(pointer), None) => match self.pointed(pointer.content) {
                Some(pick::Hit::Block(key)) => Some(key),
                _ => None,
            },
            _ => None,
        };
        let before = std::mem::replace(&mut self.hovered, next.clone());
        let event = match (&next, self.pointer) {
            (None, _) => before.is_some().then_some(SceneEvent::Hover(None)),
            (Some(key), Some(pointer)) => (moved || before.as_ref() != Some(key)).then(|| {
                let [x, y] = pointer.at;
                SceneEvent::Hover(Some(HoverPoint {
                    cell: cell_of(key),
                    x,
                    y,
                }))
            }),
            (Some(_), None) => None,
        };
        self.told.extend(event);
        before != next
    }

    /// The content box's width and height in CSS pixels, when it has both.
    fn content_size(&self) -> Option<[f32; 2]> {
        let [left, top, right, bottom] = self.padding;
        let [width, height] = self.content.unwrap_or([
            self.canvas.client_width() as f32 - left - right,
            self.canvas.client_height() as f32 - top - bottom,
        ]);
        (width > 0.0 && height > 0.0).then_some([width, height])
    }

    /// What is seen first at `content`, in CSS pixels from the content
    /// box's top left. Off the content box, as a pointer let go past the
    /// canvas's edge, nothing is seen.
    fn pointed(&self, [x, y]: [f32; 2]) -> Option<pick::Hit<Key>> {
        let [width, height] = self.content_size()?;
        if !(0.0..=width).contains(&x) || !(0.0..=height).contains(&y) {
            return None;
        }
        let aspect = Some(self.blocks.aspect())
            .filter(|aspect| aspect.is_finite() && *aspect > 0.0)
            .unwrap_or(width / height);
        let ray = self
            .camera
            .ray([(2.0 * x / width - 1.0) * aspect, 1.0 - 2.0 * y / height]);
        let blocks = self
            .settled
            .iter()
            .map(|(key, shown)| (key, shown.at, shown.opacity < 1.0));
        Some(match pick::first(&ray, blocks, BLOCK)? {
            pick::Hit::Block(key) => pick::Hit::Block(key.clone()),
            pick::Hit::Faint => pick::Hit::Faint,
        })
    }

    /// Draws the frame of `frame` as tubes, the bars from `corner` with the
    /// ball where they meet, and its glow, seen by `camera`. The tubes, the
    /// bars and the ball are made again only when the frame or the corner
    /// changed: only the glow follows the camera.
    fn axes(&self, view_projection: &[f32; 16], camera: &Camera, frame: Bounds, corner: Corner) {
        let mut kept = self.shapes.borrow_mut();
        let shapes = match &mut *kept {
            Some((f, c, shapes)) if *f == frame && *c == corner => shapes,
            slot => {
                let made = axes::shapes(&frame, corner, self.ink, self.look);
                &mut slot.insert((frame, corner, made)).2
            }
        };
        self.strokes
            .draw(view_projection, &shapes.tubes, Sides::Front, Blend::Over);
        self.blocks.pieces(
            view_projection,
            camera.position(),
            camera.headlight(),
            &[(Finish::Bar, &shapes.rods), (Finish::Joint, &shapes.ball)],
        );
        let glow = axes::glow(shapes.meet, camera.right(), camera.up(), self.ink);
        self.strokes
            .draw(view_projection, &glow, Sides::Both, self.glow);
    }

    /// Draws the picture of now: the solid blocks, the frame and the bars
    /// from the corner nearest the camera, chosen again from the corner
    /// before, the faint blocks over them, then a title past each bar. While a movement runs it is the
    /// movement's at the time of the frame.
    fn draw(&mut self) {
        self.hover(false);
        let moving = self.movement.as_ref().map(|movement| movement.at(self.now));
        let (pose, shown, frame, letters, headings) = match &moving {
            Some(picture) => (
                picture.pose,
                &picture.blocks,
                picture.frame,
                &picture.letters,
                &picture.headings,
            ),
            None => (
                self.camera.pose,
                &self.settled,
                self.outline,
                &self.settled_letters,
                &self.settled_headings,
            ),
        };
        let camera = Camera {
            pose,
            moved: self.camera.moved,
        };
        let aspect = self.blocks.aspect();
        let view_projection = camera.matrix(aspect, &self.reach.unwrap_or(self.bounds));
        let toward = camera.toward();
        let layers = instances::layers(shown.values(), toward);
        let lit = self
            .hovered
            .as_ref()
            .and_then(|key| shown.get(key))
            .map(|block| block.at);
        // The selected cell's outline goes with its block through a
        // movement; a cell with no block has it where the cell is.
        let selected = self
            .selected
            .as_ref()
            .map(|(key, at)| shown.get(key).map_or(*at, |block| block.at));
        let box_round = |at: [f32; 3], grow: f32, color| {
            let half = BLOCK * grow / 2.0;
            let bounds = Bounds {
                low: at.map(|c| c - half),
                high: at.map(|c| c + half),
            };
            axes::outlined(&bounds, color)
        };
        // The hover outline goes under the faint blocks and the selected
        // one over them, as the TypeScript engine's `renderOrder` 0 and 2.
        let hovered = lit.map_or_else(Vec::new, |at| box_round(at, HOVER_GROW, self.ink));
        let chosen: Vec<_> = selected
            .into_iter()
            .flat_map(|at| SELECTED_GROWS.map(|grow| box_round(at, grow, self.selection)))
            .flatten()
            .collect();
        let floats = |blocks: &[Shown]| -> Vec<f32> {
            blocks
                .iter()
                .flat_map(|block| {
                    let color = palette::color(block.tone);
                    let color = if Some(block.at) == lit {
                        palette::hovered(color)
                    } else {
                        color
                    };
                    block.at.into_iter().chain(color).chain([block.opacity])
                })
                .collect()
        };
        let written: Vec<Text<Spot>> = letters
            .iter()
            .filter(|(_, letter)| letter.opacity > 0.0)
            .map(|(spot, letter)| Text {
                texture: spot.clone(),
                corners: fit::cell::quad(
                    letter.at,
                    spot.toward.map(|c| c as f32),
                    letter.up,
                    BLOCK,
                ),
                ink: letter.ink,
                opacity: letter.opacity,
            })
            .collect();
        let corner = frame.map(|_| axes::choose_corner(toward, camera.right(), self.corner));
        // The cells' texts and the axes go on the solid blocks, under the
        // faint ones, as the TypeScript engine draws its faint blocks after
        // the axes (`renderOrder` 1).
        let between = || {
            self.strokes.lines(&view_projection, &hovered);
            if let Some(texts) = &self.letters
                && !written.is_empty()
            {
                texts.draw(&view_projection, Among::Blocks, &written);
            }
            if let (Some(frame), Some(corner)) = (frame, corner) {
                self.axes(&view_projection, &camera, frame, corner);
            }
        };
        self.blocks.draw(
            &Frame {
                clear: self.clear,
                view_projection,
                camera: camera.position(),
                head: camera.headlight(),
                solid: &floats(&layers.solid),
                faint: &floats(&layers.faint),
                backdrop: self.backdrop.as_ref(),
            },
            between,
        );
        self.strokes.lines(&view_projection, &chosen);
        let named: Vec<Text<Tag>> = headings
            .iter()
            .filter(|(_, heading)| heading.opacity > 0.0)
            .map(|(tag, heading)| Text {
                texture: tag.clone(),
                corners: heading.corners,
                ink: self.ink,
                opacity: heading.opacity,
            })
            .collect();
        if let Some(names) = &self.names
            && !named.is_empty()
        {
            names.draw(&view_projection, Among::Blocks, &named);
        }
        let (Some(frame), Some(corner)) = (frame, corner) else {
            return;
        };
        let centres: Vec<[f32; 3]> = layers
            .solid
            .iter()
            .chain(&layers.faint)
            .map(|block| block.at)
            .collect();
        let places: Vec<Text<usize>> = fit::titles(&camera, &frame, corner, &self.labels, &centres)
            .into_iter()
            .enumerate()
            .filter_map(|(texture, area)| {
                let fit::Area { low, high } = area?;
                let ([left, bottom], [right, top]) = (low, high);
                let (left, right) = (left / aspect, right / aspect);
                Some(Text {
                    texture,
                    corners: [
                        [left, bottom, 0.0],
                        [right, bottom, 0.0],
                        [left, top, 0.0],
                        [right, top, 0.0],
                    ],
                    ink: self.ink,
                    opacity: 1.0,
                })
            })
            .collect();
        if let Some(titles) = &self.titles {
            titles.draw(&view_projection, Among::Screen, &places);
        }
        self.corner = Some(corner);
    }
}

/// The screen's pixel ratio, up to the ratio drawn at; 1 without a window.
fn pixel_ratio(window: Option<&Window>) -> f64 {
    window
        .map_or(1.0, Window::device_pixel_ratio)
        .clamp(1.0, canvas::MAX_PIXEL_RATIO)
}

/// Whether the viewer's system asks for reduced motion now, read on each
/// change, as the TypeScript engine reads it; false without a window that
/// can tell.
fn reduced_motion() -> bool {
    web_sys::window()
        .and_then(|window| window.match_media("(prefers-reduced-motion: reduce)").ok())
        .flatten()
        .is_some_and(|query| query.matches())
}

/// The cell a block's key names.
fn cell_of(key: &Key) -> matrix_view::CellRef {
    matrix_view::CellRef {
        account: key.account.clone(),
        product: key.product.clone(),
        metric: key.metric.clone(),
    }
}

/// Where `event` is, in CSS pixels from the viewport's corner.
fn client(event: &PointerEvent) -> [f32; 2] {
    [event.client_x(), event.client_y()].map(|at| at as f32)
}

/// The content box of `entry` in screen pixels, when the browser tells it.
fn device_pixels(entry: &ResizeObserverEntry) -> Option<[f64; 2]> {
    let sizes =
        js_sys::Reflect::get(entry, &JsValue::from_str("devicePixelContentBoxSize")).ok()?;
    let size = sizes.dyn_into::<js_sys::Array>().ok()?.get(0);
    let side = |name: &str| {
        js_sys::Reflect::get(&size, &JsValue::from_str(name))
            .ok()?
            .as_f64()
    };
    Some([side("inlineSize")?, side("blockSize")?])
}

/// A canvas the page gives no CSS size takes its size on the page from its
/// `width` and `height`, which `resize` sets at the pixel ratio, so each
/// resize would grow it again. Each side whose computed size follows its
/// attribute is held in CSS at the computed size it has now, which counts
/// padding as the canvas's `box-sizing` does. A canvas sized by CSS is left
/// to follow the page. Gives the sides held, each with its inline value
/// before.
fn pin_unstyled_size(window: &Window, canvas: &HtmlCanvasElement) -> Vec<(&'static str, String)> {
    let mut pinned = Vec::new();
    let Ok(Some(computed)) = window.get_computed_style(canvas) else {
        return pinned;
    };
    let style = canvas.style();
    for side in ["width", "height"] {
        let attribute = || match side {
            "width" => canvas.width(),
            _ => canvas.height(),
        };
        let set_attribute = |value: u32| match side {
            "width" => canvas.set_width(value),
            _ => canvas.set_height(value),
        };
        let Ok(before) = computed.get_property_value(side) else {
            continue;
        };
        let value = attribute();
        set_attribute(value.saturating_add(1));
        let follows = computed
            .get_property_value(side)
            .is_ok_and(|after| after != before);
        set_attribute(value);
        if follows {
            let inline = style.get_property_value(side).unwrap_or_default();
            if style.set_property(side, &before).is_ok() {
                pinned.push((side, inline));
            }
        }
    }
    pinned
}

impl Drop for WebGlScene {
    /// Cancels the frame asked for before the ticker it would call goes.
    fn drop(&mut self) {
        let mut drawing = self.drawing.borrow_mut();
        drawing.settle();
        drawing.set_spinning(false);
    }
}

impl Scene for WebGlScene {
    /// Shows `input`'s model. From the model before, the cells move to
    /// their new places, new ones fade in, gone ones fade out, and the
    /// camera moves with them, unless the viewer's system asks for reduced
    /// motion. A change while moving goes on from what is shown then.
    fn apply(&mut self, input: SceneInput<'_>) {
        let shown: BTreeMap<Key, Shown> = input
            .model
            .cells()
            .iter()
            .flat_map(|cell| {
                instances::blocks([(cell.at(), cell.look())])
                    .into_iter()
                    .map(|Block { at, tone }| {
                        (
                            key_of(cell),
                            Shown {
                                at,
                                tone,
                                opacity: instances::opacity(cell.dimmed()),
                            },
                        )
                    })
            })
            .collect();
        let frame = input.model.frame().map(|frame| Bounds {
            low: frame.low().map(cells),
            high: frame.high().map(cells),
        });
        let mut drawing = self.drawing.borrow_mut();
        drawing.selected = input
            .model
            .cells()
            .iter()
            .find(|cell| cell.selected())
            .map(|cell| (key_of(cell), cell.at().map(cells)));
        let before = drawing.movement.as_ref().map_or_else(
            || Picture {
                blocks: drawing.settled.clone(),
                pose: drawing.camera.pose,
                frame: drawing.outline,
                letters: drawing.settled_letters.clone(),
                headings: drawing.settled_headings.clone(),
            },
            |movement| movement.at(drawing.now),
        );
        let reach_before = drawing.reach.unwrap_or(drawing.bounds);
        drawing.write_titles(input.model.axes().iter().map(|axis| axis.title()).collect());
        drawing.outline = frame;
        let centres: Vec<[f32; 3]> = input
            .model
            .cells()
            .iter()
            .map(|cell| cell.at().map(cells))
            .collect();
        drawing.around = camera::bounds(frame, &centres);
        let (letters, words) = lettering(&input, drawing.ink);
        // Texts still fading out keep what they were written on.
        let mut kept: BTreeMap<Spot, Words> = drawing
            .lettered
            .iter()
            .filter(|(key, _)| before.letters.contains_key(*key))
            .map(|(key, written)| (key.clone(), written.clone()))
            .collect();
        kept.extend(words);
        drawing.write_letters(kept);
        drawing.settled_letters = letters.clone();
        let toward = input.model.focus().map_or([0; 3], |focus| focus.toward());
        let mut names: BTreeMap<Tag, String> = drawing
            .named
            .iter()
            .filter(|(tag, _)| before.headings.contains_key(*tag))
            .map(|(tag, (name, _))| (tag.clone(), name.clone()))
            .collect();
        names.extend(
            input
                .model
                .headers()
                .iter()
                .map(|header| (tag_of(header, toward), header.name().to_owned())),
        );
        drawing.write_names(names);
        let focus = input.model.focus().copied();
        let faced = std::mem::replace(&mut drawing.focus, focus);
        drawing.headers = input.model.headers().to_vec();
        drawing.place_names();
        let face = drawing.face;
        let bounds = drawing.fitted();
        let aspect = drawing.blocks.aspect();
        drawing.camera = match (faced, face) {
            // A new face, or the lock put back on, faces it again, and so
            // does a camera the viewer has not moved, to the names of now.
            (before, Some(face)) => {
                if before.is_none() {
                    drawing.before_face = Some((drawing.camera, drawing.bounds));
                }
                let refaced = before != focus || (input.front_locked && !drawing.locked);
                if refaced || !drawing.camera.moved {
                    Camera::facing(aspect, &face)
                } else {
                    drawing.camera
                }
            }
            (Some(_), None) => match drawing.before_face.take() {
                // Back where it came from, the same bounds keep it as it was;
                // another view is fitted from where it looked.
                Some((before, fitted)) => before
                    .reframed(aspect, &fitted, &bounds)
                    .resized(aspect, &bounds),
                None => drawing.camera.reframed(aspect, &drawing.bounds, &bounds),
            },
            (None, None) => drawing.camera.reframed(aspect, &drawing.bounds, &bounds),
        };
        drawing.locked = input.front_locked;
        drawing.bounds = bounds;
        let after = Picture {
            blocks: shown.clone(),
            pose: drawing.camera.pose,
            frame,
            letters: letters.clone(),
            headings: drawing.settled_headings.clone(),
        };
        let going = drawing
            .movement
            .as_ref()
            .map_or(&before, |movement| &movement.to);
        // Only the camera changing faces the same slice again, and the texts
        // stay as they are. Head on, only the lock put back changes the
        // camera alone; a lock that comes with a change of model brings the
        // texts in late, as the TypeScript engine's `show` after its
        // `setFrontLocked` does.
        let refacing = Picture {
            pose: after.pose,
            ..going.clone()
        } == after;
        if *going != after {
            // The picture changes under a press, so it taps nothing.
            drawing.taps.cancelled();
            let duration = motion::duration(reduced_motion());
            // Without frames, as in Node, nothing could move it on.
            if drawing.applied && duration > 0.0 && drawing.tick.is_some() {
                drawing.reach = Some(reach_before.including(&[bounds.low, bounds.high]));
                let now = drawing.now;
                drawing.movement = Some(if refacing {
                    Movement::refacing(before, after, now, duration)
                } else {
                    Movement::new(before, after, now, duration)
                });
                drawing.started = false;
            } else {
                drawing.settle();
            }
        }
        drawing.settled = shown;
        drawing.applied = true;
        drawing.draw();
        // A slice looked at head on stays faced: only that view has a focus.
        drawing.set_spinning(input.auto_rotate && input.model.focus().is_none());
        drawing.ask_for_frame();
        drop(drawing);
        tell_all(&self.drawing, &self.tell);
    }

    fn reset_camera(&mut self) {
        let mut drawing = self.drawing.borrow_mut();
        drawing.settle();
        let aspect = drawing.blocks.aspect();
        drawing.camera = match drawing.face {
            Some(face) => Camera::facing(aspect, &face),
            None => Camera::start(aspect, &drawing.bounds),
        };
        drawing.draw();
        drop(drawing);
        tell_all(&self.drawing, &self.tell);
    }
}

/// The padding of `canvas` in CSS pixels: left, top, right, bottom. A side
/// the browser does not give is none.
fn padding(canvas: &HtmlCanvasElement) -> [f32; 4] {
    let style =
        web_sys::window().and_then(|window| window.get_computed_style(canvas).ok().flatten());
    ["left", "top", "right", "bottom"].map(|side| {
        style
            .as_ref()
            .and_then(|style| style.get_property_value(&format!("padding-{side}")).ok())
            .and_then(|value| value.trim_end_matches("px").parse::<f32>().ok())
            .filter(|value| value.is_finite())
            .unwrap_or(0.0)
    })
}

/// Tells what `drawing` keeps to tell, after its borrow ends.
fn tell_all(drawing: &RefCell<Drawing>, tell: &Tell) {
    let told = std::mem::take(&mut drawing.borrow_mut().told);
    for event in told {
        tell(event);
    }
}

/// The texts of the cells of `input`'s model that have one, each on the
/// face its head-on view looks at, and what each says. A text on a block
/// is in `palette::lettering`; one on an empty cell is in `ink`, the
/// theme's.
fn lettering(
    input: &SceneInput<'_>,
    ink: [f32; 3],
) -> (BTreeMap<Spot, Letter>, BTreeMap<Spot, Words>) {
    let Some(focus) = input.model.focus() else {
        return (BTreeMap::new(), BTreeMap::new());
    };
    let toward = focus.toward();
    let up = focus.up().map(|c| c as f32);
    input
        .model
        .cells()
        .iter()
        .filter_map(|cell| {
            let label = cell.label()?;
            let spot = Spot {
                cell: key_of(cell),
                toward,
            };
            let (ink, ringed) = match cell.look() {
                matrix_view::Look::Block(_) => (palette::lettering(), true),
                matrix_view::Look::Empty => (ink, false),
            };
            let letter = Letter {
                at: cell.at().map(cells),
                up,
                ink,
                opacity: 1.0,
            };
            let marks: Vec<String> = label.marks().iter().map(usize::to_string).collect();
            let words = Words {
                text: label.value().text().to_owned(),
                marks: marks.join(","),
                ringed,
            };
            Some(((spot.clone(), letter), (spot, words)))
        })
        .unzip()
}

/// Where each name of `headers` written in `named` goes beside `face`, in
/// cells, on the plane of the blocks' fronts. RUST_ENGINE.md "정면의 행과
/// 열 이름".
fn heading(
    face: &Face,
    toward: [i32; 3],
    headers: &[matrix_view::Header],
    named: &BTreeMap<Tag, (String, Label)>,
) -> BTreeMap<Tag, Heading> {
    let up = face.up;
    let right = cross(up, face.toward);
    let written: Vec<(Tag, [f32; 3], fit::header::Name)> = headers
        .iter()
        .filter_map(|header| {
            let tag = tag_of(header, toward);
            let (_, label) = named.get(&tag)?;
            let at = header.at().map(cells);
            let away = header.away().map(|c| c as f32);
            let name = fit::header::Name {
                at: [dot(at, right), dot(at, up)],
                away: [dot(away, right), dot(away, up)],
                size: fit::header::size(label),
            };
            Some((tag, at, name))
        })
        .collect();
    let names: Vec<fit::header::Name> = written.iter().map(|(_, _, name)| *name).collect();
    written
        .into_iter()
        .zip(fit::header::place(&names))
        .filter_map(|((tag, at, _), corners)| {
            let corners = corners?;
            let depth = dot(at, face.toward) + BLOCK / 2.0;
            let corners = corners.map(|[x, y]| {
                std::array::from_fn(|i| {
                    let along = |axis: [f32; 3]| axis.get(i).copied().unwrap_or(0.0);
                    along(right) * x + along(up) * y + along(face.toward) * depth
                })
            });
            Some((
                tag,
                Heading {
                    corners,
                    opacity: 1.0,
                },
            ))
        })
        .collect()
}

/// The name of `header` beside the face that looks `toward`.
fn tag_of(header: &matrix_view::Header, toward: [i32; 3]) -> Tag {
    Tag {
        axis: header.axis().title(),
        id: header.id().to_owned(),
        toward,
    }
}

fn dot([ax, ay, az]: [f32; 3], [bx, by, bz]: [f32; 3]) -> f32 {
    ax * bx + ay * by + az * bz
}

fn cross([ax, ay, az]: [f32; 3], [bx, by, bz]: [f32; 3]) -> [f32; 3] {
    [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx]
}

/// The coordinates of `cell`, the same in one model and the next.
fn key_of(cell: &matrix_view::CubeCell) -> Key {
    Key {
        account: cell.account().to_owned(),
        product: cell.product().map(str::to_owned),
        metric: cell.metric().to_owned(),
    }
}

/// A length of the model, in cells.
fn cells(units: i32) -> f32 {
    units as f32 / matrix_view::CELL as f32
}
