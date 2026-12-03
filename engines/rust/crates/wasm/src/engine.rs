use std::cell::{Cell, OnceCell, RefCell};
use std::collections::VecDeque;
use std::rc::{Rc, Weak};

use js_sys::{Function, Object, Reflect, WeakRef};
use matrix_engine::{HoverPoint, Outcome, SceneEvent};
use matrix_view::{CellRef, CubeView, SliceError, SliceRef, Tone};
use wasm_bindgen::prelude::*;

use matrix_render::appearance::{Appearance, Background, Theme};
use matrix_render::palette;

use crate::argument::{Expected, Fields, Invalid, strings};
use crate::js::to_js;
use crate::types::{AppearanceArgs, EngineArgs, SliceArgs};
use crate::{Matrix, error};

#[wasm_bindgen(typescript_custom_section)]
const CUBE_TYPES: &str = include_str!("cube.d.ts");

#[wasm_bindgen]
extern "C" {
    /// What `slice` takes, as JS passes it. Read with `read_slice_options`.
    #[wasm_bindgen(typescript_type = "SliceOptions")]
    pub type SliceOptions;
}

/// The listeners, each with the number its stop function removes.
type Listeners = Rc<RefCell<Vec<(u32, Function)>>>;

/// The engine. Shared with the scene's hover sink.
type Inner = Rc<RefCell<matrix_engine::Engine>>;

/// The state of a cube, made without a canvas. RUST_ENGINE.md "엔진의 상태".
///
/// Every method takes `&self` and borrows the engine only for its own work,
/// so a listener that calls the engine again finds nothing borrowed.
/// RUST_ENGINE.md "알림".
#[wasm_bindgen]
pub struct Engine {
    inner: Inner,
    states: Rc<States>,
    pointing: Rc<Pointing>,
    next_listener: Cell<u32>,
    itself: Rc<Itself>,
}

/// The engine's own JS object: weakly always, and strongly while a canvas
/// is attached. Without the strong hold the garbage collector frees an
/// engine that draws but nothing in JS references, and the drawing stops.
/// RUST_ENGINE.md "만들고 없애기".
#[derive(Default)]
struct Itself {
    weak: OnceCell<WeakRef>,
    held: RefCell<Option<Object>>,
}

impl Itself {
    fn hold(&self) {
        *self.held.borrow_mut() = self.weak.get().and_then(WeakRef::deref);
    }

    fn release(&self) {
        self.held.borrow_mut().take();
    }

    /// Holds the engine while its canvas is on the page. One taken off the
    /// page lets the garbage collector free the engine once nothing in JS
    /// references it either; one put back is held again.
    fn placed(&self, on_page: bool) {
        if on_page {
            self.hold();
        } else {
            self.release();
        }
    }
}

/// The engine of `matrix`. `options` is `{ date }`, the query date the
/// engine keeps. The TypeScript engine's `createEngine`.
#[wasm_bindgen(js_name = createEngine, unchecked_return_type = "Engine")]
pub fn create_engine(
    matrix: &Matrix,
    #[wasm_bindgen(unchecked_param_type = "EngineOptions")] options: JsValue,
) -> Result<JsValue, JsValue> {
    let engine = Engine::new(matrix, options)?;
    let itself = Rc::clone(&engine.itself);
    let object = JsValue::from(engine);
    // A browser without `WeakRef` has no `FinalizationRegistry` either, so
    // nothing frees the engine there and there is nothing to hold.
    if Reflect::has(&js_sys::global(), &JsValue::from_str("WeakRef")).unwrap_or(false) {
        let _ = itself
            .weak
            .set(WeakRef::new(object.unchecked_ref::<Object>()));
    }
    Ok(object)
}

#[wasm_bindgen]
impl Engine {
    fn new(matrix: &Matrix, options: JsValue) -> Result<Engine, JsValue> {
        let options = read_options(&options).map_err(|invalid| error::invalid(&invalid))?;
        let inner = matrix_engine::Engine::new(matrix.inner.clone(), &options.date)
            .map_err(|error| error::slice_error(&error))?;
        let inner: Inner = Rc::new(RefCell::new(inner));
        let states = Rc::new(States::default());
        Ok(Engine {
            pointing: Rc::new(Pointing::new(Rc::downgrade(&inner), Rc::clone(&states))),
            states,
            inner,
            next_listener: Cell::new(0),
            itself: Rc::default(),
        })
    }

    /// Puts `accounts` in the cube, in taxonomy order once each. An account
    /// the taxonomy lacks is a `QueryError` and changes nothing.
    #[wasm_bindgen(js_name = setAccounts)]
    pub fn set_accounts(
        &self,
        #[wasm_bindgen(unchecked_param_type = "string[]")] accounts: JsValue,
    ) -> Result<(), JsValue> {
        let accounts =
            strings(&accounts, "accounts").map_err(|invalid| error::invalid(&invalid))?;
        let accounts: Vec<&str> = accounts.iter().map(String::as_str).collect();
        self.change(|engine| engine.set_accounts(&accounts))
    }

    /// Looks at `view`: the whole cube, a slice pulled out of it, or a slice
    /// head on. A slice the cube lacks is a `QueryError` and changes nothing.
    #[wasm_bindgen(js_name = setView)]
    pub fn set_view(
        &self,
        #[wasm_bindgen(unchecked_param_type = "CubeView")] view: JsValue,
    ) -> Result<(), JsValue> {
        let view = read_view(&view).map_err(|invalid| error::invalid(&invalid))?;
        self.change(|engine| engine.set_view(view))
    }

    /// Steps out of the front into its slice, and out of a slice into the
    /// whole cube. In the whole cube it does nothing.
    pub fn back(&self) -> Result<(), JsValue> {
        self.change(matrix_engine::Engine::back)
    }

    /// Selects `cell`, or clears the selection with `null` or `undefined`. A cell the
    /// cube cannot pick is a `QueryError` and changes nothing.
    pub fn select(
        &self,
        #[wasm_bindgen(unchecked_param_type = "CellRef | null | undefined")] cell: JsValue,
    ) -> Result<(), JsValue> {
        let cell = read_cell(&cell).map_err(|invalid| error::invalid(&invalid))?;
        self.change(|engine| engine.select(cell))
    }

    /// The values of the slice looked at, on the state's date and accounts,
    /// read in the chosen `situation`. `undefined` for the whole cube.
    #[wasm_bindgen(unchecked_return_type = "Slice | undefined")]
    pub fn slice(&self, options: Option<SliceOptions>) -> Result<JsValue, JsValue> {
        let options =
            read_slice_options(options.as_ref()).map_err(|invalid| error::invalid(&invalid))?;
        let values = self.with_engine(|engine| engine.slice(options.situation));
        match values.map_err(|error| error::slice_error(&error))? {
            Some(values) => to_js(&values),
            None => Ok(JsValue::UNDEFINED),
        }
    }

    /// A new object on every read.
    #[wasm_bindgen(getter, unchecked_return_type = "EngineState")]
    pub fn state(&self) -> Result<JsValue, JsValue> {
        let state = self.with_engine(|engine| engine.state().clone());
        to_js(&state)
    }

    /// What the cube shows now. A new object on every read.
    #[wasm_bindgen(getter, unchecked_return_type = "CubeModel")]
    pub fn cube(&self) -> Result<JsValue, JsValue> {
        let model = self.with_engine(|engine| engine.model().clone());
        to_js(&model)
    }

    /// Calls `listener` with the new state after every change. Returns the
    /// function that stops it; calling that again does nothing.
    #[wasm_bindgen(unchecked_return_type = "() => void")]
    pub fn subscribe(
        &self,
        #[wasm_bindgen(unchecked_param_type = "(state: EngineState) => void")] listener: JsValue,
    ) -> Result<JsValue, JsValue> {
        let listener: Function = listener.dyn_into().map_err(|_| {
            error::invalid(&[Invalid {
                key: "listener",
                expected: Expected::Function,
            }])
        })?;
        let id = self.next_listener.get();
        self.next_listener.set(id.wrapping_add(1));
        self.states.listeners.borrow_mut().push((id, listener));
        let listeners = Rc::clone(&self.states.listeners);
        let stop = Closure::<dyn FnMut()>::new(move || {
            listeners.borrow_mut().retain(|(each, _)| *each != id);
        });
        Ok(stop.into_js_value())
    }

    /// Calls `listener` with the cell under a resting mouse, its value and
    /// where the mouse is, and with `undefined` once it leaves the cell, the
    /// canvas is let go of, or another is attached. Returns the function
    /// that stops it; calling that again does nothing.
    #[wasm_bindgen(js_name = subscribeHover, unchecked_return_type = "() => void")]
    pub fn subscribe_hover(
        &self,
        #[wasm_bindgen(unchecked_param_type = "(hover: CubeHover | undefined) => void")]
        listener: JsValue,
    ) -> Result<JsValue, JsValue> {
        let listener: Function = listener.dyn_into().map_err(|_| {
            error::invalid(&[Invalid {
                key: "listener",
                expected: Expected::Function,
            }])
        })?;
        let id = self.next_listener.get();
        self.next_listener.set(id.wrapping_add(1));
        self.pointing.listeners.borrow_mut().push((id, listener));
        let listeners = Rc::clone(&self.pointing.listeners);
        let stop = Closure::<dyn FnMut()>::new(move || {
            listeners.borrow_mut().retain(|(each, _)| *each != id);
        });
        Ok(stop.into_js_value())
    }

    /// Draws the cube on `canvas` from now on, after letting go of a canvas
    /// attached before. A canvas the browser gives no WebGL2 for is told in
    /// the result, not thrown; the rest of the engine works without it.
    #[wasm_bindgen(unchecked_return_type = "AttachResult")]
    pub fn attach(
        &self,
        #[wasm_bindgen(unchecked_param_type = "HTMLCanvasElement")] canvas: JsValue,
        #[wasm_bindgen(unchecked_optional_param_type = "Appearance | null")] appearance: JsValue,
    ) -> Result<JsValue, JsValue> {
        let canvas = read_canvas(canvas).map_err(|invalid| error::invalid(&invalid))?;
        let appearance =
            read_appearance(&appearance).map_err(|invalid| error::invalid(&invalid))?;
        self.dispose();
        let pointing = Rc::clone(&self.pointing);
        let tell: matrix_render::Tell = Rc::new(move |event| pointing.heard(event));
        let itself = Rc::clone(&self.itself);
        let placed: matrix_render::Placed = Rc::new(move |on_page| itself.placed(on_page));
        let attached = matrix_render::attach(&canvas, appearance, tell, placed)?;
        let outcome = match attached {
            Ok(scene) => {
                self.with_engine_mut(|engine| engine.attach(Box::new(scene)));
                self.itself.hold();
                self.pointing.tell();
                AttachOutcome {
                    ok: true,
                    reason: None,
                }
            }
            Err(matrix_render::Unavailable::WebGl2) => AttachOutcome {
                ok: false,
                reason: Some(AttachReason::WebglUnavailable),
            },
        };
        to_js(&outcome)
    }

    /// Turns the cube by itself, or stops it. A value that is not a boolean
    /// is a `QueryError` and changes nothing. Set before attaching, it
    /// applies once attached.
    #[wasm_bindgen(js_name = setAutoRotate)]
    pub fn set_auto_rotate(
        &self,
        #[wasm_bindgen(unchecked_param_type = "boolean")] on: JsValue,
    ) -> Result<(), JsValue> {
        let on = switch(&on)?;
        self.change(|engine| Ok(engine.set_auto_rotate(on)))
    }

    /// Locks turning the head-on view, or unlocks it. A value that is not a
    /// boolean is a `QueryError` and changes nothing. Set before attaching,
    /// it applies once attached.
    #[wasm_bindgen(js_name = setFrontLocked)]
    pub fn set_front_locked(
        &self,
        #[wasm_bindgen(unchecked_param_type = "boolean")] on: JsValue,
    ) -> Result<(), JsValue> {
        let on = switch(&on)?;
        self.change(|engine| Ok(engine.set_front_locked(on)))
    }

    /// Puts the camera back where it starts. An engine not attached does
    /// nothing. The state does not change, so no listener is told.
    #[wasm_bindgen(js_name = resetCamera)]
    pub fn reset_camera(&self) {
        self.with_engine_mut(matrix_engine::Engine::reset_camera);
        self.pointing.tell();
    }

    /// Stops drawing, frees what drawing used, and tells the hover
    /// listeners the hover ended. The engine keeps its state and listeners
    /// and can attach again, as in the TypeScript engine; disposing again
    /// does nothing. `free` frees the engine itself.
    pub fn dispose(&self) {
        self.with_engine_mut(matrix_engine::Engine::detach);
        self.itself.release();
        self.pointing.ended();
    }
}

impl Engine {
    /// What `read` gives from the engine. Every JS value, errors included,
    /// is built after the borrow ends, so a call from JS while it is built
    /// would find nothing borrowed.
    fn with_engine<T>(&self, read: impl FnOnce(&matrix_engine::Engine) -> T) -> T {
        read(&self.inner.borrow())
    }

    /// What `change` makes of the engine, the borrow ended.
    fn with_engine_mut<T>(&self, change: impl FnOnce(&mut matrix_engine::Engine) -> T) -> T {
        change(&mut self.inner.borrow_mut())
    }

    /// Makes `change` on the engine and then tells the listeners. The error
    /// is built after the borrow ends.
    fn change(
        &self,
        change: impl FnOnce(&mut matrix_engine::Engine) -> Result<Outcome, SliceError>,
    ) -> Result<(), JsValue> {
        let outcome = self.with_engine_mut(change);
        self.pointing.tell();
        let outcome = outcome.map_err(|error| error::slice_error(&error))?;
        self.tell(outcome)
    }

    /// Tells every listener of a change, after every borrow of the engine has
    /// ended. RUST_ENGINE.md "알림".
    fn tell(&self, outcome: Outcome) -> Result<(), JsValue> {
        if outcome == Outcome::Unchanged {
            return Ok(());
        }
        let changed = self.with_engine(|engine| engine.state().clone());
        self.states.tell(changed)
    }
}

/// The state listeners, and the states of changes not yet told, oldest
/// first. Shared with what the scene tells, since a tap changes the state.
#[derive(Default)]
struct States {
    listeners: Listeners,
    untold: RefCell<VecDeque<matrix_engine::EngineState>>,
    /// Whether listeners are being told now, so a change a listener makes
    /// waits its turn instead of overtaking the one being told.
    telling: Cell<bool>,
}

impl States {
    /// Tells every listener of `changed`. Changes are told in the order
    /// they were made: one a listener makes is told after the change being
    /// told. What a listener throws, or a state that cannot be built for
    /// it, stops the telling and is thrown to the caller that changed the
    /// state, as in the TypeScript engine; the changes not yet told are
    /// dropped, so the next change is told on its own.
    fn tell(&self, changed: matrix_engine::EngineState) -> Result<(), JsValue> {
        self.untold.borrow_mut().push_back(changed);
        if self.telling.replace(true) {
            return Ok(());
        }
        // A `while let` would hold the queue borrowed through the body, where
        // a listener may add to it.
        loop {
            let Some(changed) = self.untold.borrow_mut().pop_front() else {
                break;
            };
            let listeners: Vec<Function> = self
                .listeners
                .borrow()
                .iter()
                .map(|(_, listener)| listener.clone())
                .collect();
            for listener in listeners {
                let told = to_js(&changed).and_then(|state| listener.call1(&JsValue::NULL, &state));
                if let Err(thrown) = told {
                    self.untold.borrow_mut().clear();
                    self.telling.set(false);
                    return Err(thrown);
                }
            }
        }
        self.telling.set(false);
        Ok(())
    }
}

/// What the scene told of the pointer and has not been acted on yet, with
/// the hover listeners. The scene tells while the engine may be borrowed,
/// so each is acted on once nothing is: a hover is named and told, a tap
/// selects. RUST_ENGINE.md "가리킨 칸", "눌러서 고르기".
struct Pointing {
    /// Weak, since the scene holds this: the engine owns the scene, and a
    /// freed engine drops it and lets go of the canvas.
    inner: Weak<RefCell<matrix_engine::Engine>>,
    states: Rc<States>,
    /// The hover listeners.
    listeners: Listeners,
    untold: RefCell<VecDeque<SceneEvent>>,
    telling: Cell<bool>,
    /// Whether the last told was a cell, so an end is told once.
    over: Cell<bool>,
}

impl Pointing {
    fn new(inner: Weak<RefCell<matrix_engine::Engine>>, states: Rc<States>) -> Pointing {
        Pointing {
            inner,
            states,
            listeners: Rc::default(),
            untold: RefCell::default(),
            telling: Cell::new(false),
            over: Cell::new(false),
        }
    }

    /// What the scene tells, told now unless the engine is borrowed.
    fn heard(&self, event: SceneEvent) {
        self.untold.borrow_mut().push_back(event);
        self.tell();
    }

    /// The hover ends with the canvas it was on.
    fn ended(&self) {
        self.heard(SceneEvent::Hover(None));
    }

    /// Tells what is untold, oldest first, unless the engine is borrowed or
    /// this is already telling. A listener that throws is reported, since
    /// no caller is there to throw to, and the others are still told.
    fn tell(&self) {
        let Some(inner) = self.inner.upgrade() else {
            return;
        };
        if inner.try_borrow_mut().is_err() || self.telling.replace(true) {
            return;
        }
        // A `while let` would hold the queue borrowed through the body, where
        // a listener may add to it.
        loop {
            let Some(event) = self.untold.borrow_mut().pop_front() else {
                break;
            };
            let point = match event {
                SceneEvent::Hover(point) => point,
                SceneEvent::Pick(cell) => {
                    self.select(&inner, cell);
                    continue;
                }
            };
            if point.is_none() && !self.over.get() {
                continue;
            }
            self.over.set(point.is_some());
            let listeners: Vec<Function> = self
                .listeners
                .borrow()
                .iter()
                .map(|(_, listener)| listener.clone())
                .collect();
            if listeners.is_empty() {
                continue;
            }
            let hover = match point {
                Some(point) => named(&inner, &point),
                None => Ok(JsValue::UNDEFINED),
            };
            for listener in listeners {
                let told = hover
                    .clone()
                    .and_then(|hover| listener.call1(&JsValue::NULL, &hover));
                if let Err(thrown) = told {
                    report(&thrown);
                }
            }
        }
        self.telling.set(false);
    }
}

impl Pointing {
    /// Selects the tapped `cell`, or clears the selection for `None`, and
    /// tells the state listeners as `select` does. A cell the engine does
    /// not take, or a listener that throws, is reported, since no caller
    /// is there to throw to.
    fn select(&self, inner: &Inner, cell: Option<CellRef>) {
        let selected = {
            let mut engine = inner.borrow_mut();
            engine
                .select(cell)
                .map(|outcome| (outcome == Outcome::Changed).then(|| engine.state().clone()))
        };
        match selected {
            Ok(Some(changed)) => {
                if let Err(thrown) = self.states.tell(changed) {
                    report(&thrown);
                }
            }
            Err(error) => report(&error::slice_error(&error)),
            Ok(None) => {}
        }
    }
}

/// The cell at `point` with its names and value, built after the borrow of
/// the engine ends.
fn named(inner: &Inner, point: &HoverPoint) -> Result<JsValue, JsValue> {
    let named = inner.borrow().hover(point);
    let named = named.map_err(|error| error::slice_error(&error))?;
    to_js(&named)
}

/// `reportError`, where the host has it, and `console.error` otherwise.
fn report(thrown: &JsValue) {
    let global = js_sys::global();
    let reporter = Reflect::get(&global, &JsValue::from_str("reportError"))
        .ok()
        .and_then(|reporter| reporter.dyn_into::<Function>().ok());
    let reported = match reporter {
        Some(reporter) => reporter.call1(&JsValue::NULL, thrown),
        None => Reflect::get(&global, &JsValue::from_str("console"))
            .and_then(|console| Reflect::get(&console, &JsValue::from_str("error")))
            .and_then(|error| error.dyn_into::<Function>())
            .and_then(|error| error.call1(&JsValue::NULL, thrown)),
    };
    // A reporter that throws has nowhere further to report to.
    drop(reported);
}

fn read_options(value: &JsValue) -> Result<EngineArgs, Vec<Invalid>> {
    let mut fields = Fields::of(value, "options")?;
    let read = EngineArgs {
        date: fields.string("date"),
    };
    fields.finish(read)
}

/// A view of the wrong shape is invalid as a whole: which key is wrong
/// depends on the `mode`. The whole cube has no slice, so an `axis` or an
/// `id` with it is wrong too.
pub(crate) fn read_view(value: &JsValue) -> Result<CubeView, Vec<Invalid>> {
    let invalid = || {
        vec![Invalid {
            key: "view",
            expected: Expected::CubeView,
        }]
    };
    let mut fields = Fields::of(value, "view").map_err(|_| invalid())?;
    let view = match fields.string("mode").as_str() {
        "full" if fields.is_absent("axis") && fields.is_absent("id") => Some(CubeView::Full),
        "slice" => read_slice(&mut fields).map(CubeView::Slice),
        "front" => read_slice(&mut fields).map(CubeView::Front),
        _ => None,
    };
    fields.finish(view).ok().flatten().ok_or_else(invalid)
}

fn read_slice(fields: &mut Fields) -> Option<SliceRef> {
    let axis = fields.string("axis");
    let id = fields.string("id");
    match axis.as_str() {
        "account" => Some(SliceRef::Account(id)),
        "product" => Some(SliceRef::Product(id)),
        "metric" => Some(SliceRef::Metric(id)),
        _ => None,
    }
}

/// No options read as the default situation.
fn read_slice_options(value: Option<&SliceOptions>) -> Result<SliceArgs, Vec<Invalid>> {
    let Some(value) = value else {
        return Ok(SliceArgs { situation: None });
    };
    let mut fields = Fields::of(value, "options")?;
    let read = SliceArgs {
        situation: crate::read_situation(&mut fields),
    };
    fields.finish(read)
}

/// How the cube looks: `null` and `undefined` are the default, for the
/// whole and for each key, as the TypeScript engine takes them. An array is
/// not a look. A theme or background that is not one of its names is
/// invalid; a colour of the caller's own is not one.
fn read_appearance(value: &JsValue) -> Result<Appearance, Vec<Invalid>> {
    if value.is_null_or_undefined() {
        return Ok(Appearance::default());
    }
    if js_sys::Array::is_array(value) {
        return Err(vec![Invalid {
            key: "appearance",
            expected: Expected::Object,
        }]);
    }
    let mut fields = Fields::of(value, "appearance")?;
    let name = |value: &JsValue| value.as_string();
    let theme = fields.nullable("theme", Expected::Theme, |value| {
        name(value).and_then(|name| Theme::parse(&name))
    });
    let background = fields.nullable("background", Expected::Background, |value| {
        name(value).and_then(|name| Background::parse(&name))
    });
    let read = AppearanceArgs { theme, background };
    fields.finish(read).map(|read| Appearance {
        theme: read.theme.unwrap_or_default(),
        background: read.background.unwrap_or_default(),
    })
}

/// `null` and `undefined` are no cell, as a click on empty space passes
/// either. Anything else of the wrong shape is invalid as a whole.
pub(crate) fn read_cell(value: &JsValue) -> Result<Option<CellRef>, Vec<Invalid>> {
    if value.is_null_or_undefined() {
        return Ok(None);
    }
    let invalid = || {
        vec![Invalid {
            key: "cell",
            expected: Expected::CellRef,
        }]
    };
    let mut fields = Fields::of(value, "cell").map_err(|_| invalid())?;
    let read = CellRef {
        account: fields.string("account"),
        product: fields.optional_string("product"),
        metric: fields.string("metric"),
    };
    fields.finish(read).map(Some).map_err(|_| invalid())
}

/// The colours a page shows next to the cube, as `#rrggbb`: each tone's,
/// and the outline of the selected cell in `theme`, dark when absent. The
/// TypeScript engine's `colors`.
#[wasm_bindgen(unchecked_return_type = "Colors")]
pub fn colors(
    #[wasm_bindgen(unchecked_optional_param_type = "Theme | null")] theme: JsValue,
) -> Result<JsValue, JsValue> {
    let theme = read_theme(&theme).map_err(|invalid| error::invalid(&invalid))?;
    let tone = |tone| hex(palette::color(tone));
    to_js(&Colors {
        tones: ToneColors {
            value: tone(Tone::Value),
            exempt: tone(Tone::Exempt),
            deferred: tone(Tone::Deferred),
            allowed: tone(Tone::Allowed),
            pending: tone(Tone::Pending),
        },
        selected: hex(palette::selected(theme)),
    })
}

/// What `colors` gives. Declared by hand in `cube.d.ts`, keyed by `Tone`.
#[derive(serde::Serialize)]
struct Colors {
    tones: ToneColors,
    selected: String,
}

#[derive(serde::Serialize)]
struct ToneColors {
    value: String,
    exempt: String,
    deferred: String,
    allowed: String,
    pending: String,
}

/// `#rrggbb` of a palette colour, whose channels are bytes over 255.
fn hex(rgb: [f32; 3]) -> String {
    let [r, g, b] = rgb.map(|channel| (channel * 255.0).round() as u8);
    format!("#{r:02x}{g:02x}{b:02x}")
}

/// `null` and `undefined` are the default theme, as for `attach`.
fn read_theme(value: &JsValue) -> Result<Theme, Vec<Invalid>> {
    if value.is_null_or_undefined() {
        return Ok(Theme::default());
    }
    value
        .as_string()
        .and_then(|name| Theme::parse(&name))
        .ok_or_else(|| {
            vec![Invalid {
                key: "theme",
                expected: Expected::Theme,
            }]
        })
}

/// What `attach` gives: `{ ok: true }`, or `{ ok: false, reason }`.
#[derive(serde::Serialize)]
struct AttachOutcome {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    reason: Option<AttachReason>,
}

/// Why `attach` could not draw. The one list of reasons, so the value and
/// the declaration cannot drift apart.
#[derive(serde::Serialize, ts_rs::TS)]
#[serde(rename_all = "snake_case")]
pub(crate) enum AttachReason {
    WebglUnavailable,
}

/// An object with a `getContext` function. Its `instanceof` is not checked,
/// so a canvas from another realm, or a stand-in in a test, is read as one.
fn read_canvas(value: JsValue) -> Result<web_sys::HtmlCanvasElement, Vec<Invalid>> {
    let get_context = Reflect::get(&value, &JsValue::from_str("getContext")).ok();
    if value.is_object() && get_context.is_some_and(|get| get.is_function()) {
        Ok(value.unchecked_into())
    } else {
        Err(vec![Invalid {
            key: "canvas",
            expected: Expected::HtmlCanvasElement,
        }])
    }
}

/// `on` as a boolean, or the `QueryError` for a switch that is not one.
fn switch(on: &JsValue) -> Result<bool, JsValue> {
    on.as_bool().ok_or_else(|| {
        error::invalid(&[Invalid {
            key: "on",
            expected: Expected::Boolean,
        }])
    })
}
