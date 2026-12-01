use std::cell::{Cell, RefCell};
use std::collections::VecDeque;
use std::rc::Rc;

use js_sys::{Function, Reflect};
use matrix_engine::Outcome;
use serde::Serialize;
use wasm_bindgen::prelude::*;

use crate::argument::{Expected, Fields, Invalid, strings};
use crate::types::EngineArgs;
use crate::{Matrix, error};

#[wasm_bindgen(typescript_custom_section)]
const CUBE_TYPES: &str = include_str!("cube.d.ts");

/// The listeners, each with the number its stop function removes.
type Listeners = Rc<RefCell<Vec<(u32, Function)>>>;

/// The state of a cube, made without a canvas. RUST_ENGINE.md "엔진의 상태".
///
/// Every method takes `&self` and borrows the engine only for its own work,
/// so a listener that calls the engine again finds nothing borrowed.
/// RUST_ENGINE.md "알림".
#[wasm_bindgen]
pub struct Engine {
    /// `None` once disposed.
    inner: RefCell<Option<matrix_engine::Engine>>,
    listeners: Listeners,
    next_listener: Cell<u32>,
    /// The states of changes not yet told, oldest first.
    untold: RefCell<VecDeque<matrix_engine::EngineState>>,
    /// Whether listeners are being told now, so a change a listener makes
    /// waits its turn instead of overtaking the one being told.
    telling: Cell<bool>,
}

#[wasm_bindgen]
impl Engine {
    /// `options` is `{ date }`, the query date the engine keeps.
    #[wasm_bindgen(constructor)]
    pub fn new(
        matrix: &Matrix,
        #[wasm_bindgen(unchecked_param_type = "EngineOptions")] options: JsValue,
    ) -> Result<Engine, JsValue> {
        let options = read_options(&options).map_err(|invalid| error::invalid(&invalid))?;
        let inner = matrix_engine::Engine::new(matrix.inner.clone(), &options.date)
            .map_err(|error| error::slice_error(&error))?;
        Ok(Engine {
            inner: RefCell::new(Some(inner)),
            listeners: Rc::default(),
            next_listener: Cell::new(0),
            untold: RefCell::default(),
            telling: Cell::new(false),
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
        let outcome = self
            .inner
            .borrow_mut()
            .as_mut()
            .map(|engine| engine.set_accounts(&accounts));
        let outcome = outcome
            .ok_or_else(error::disposed)?
            .map_err(|error| error::slice_error(&error))?;
        self.tell(outcome)
    }

    /// A new object on every read.
    #[wasm_bindgen(getter, unchecked_return_type = "EngineState")]
    pub fn state(&self) -> Result<JsValue, JsValue> {
        let state = self.with_engine(|engine| engine.state().clone())?;
        Ok(state.serialize(&serde_wasm_bindgen::Serializer::json_compatible())?)
    }

    /// What the cube shows now. A new object on every read.
    #[wasm_bindgen(getter, unchecked_return_type = "CubeModel")]
    pub fn cube(&self) -> Result<JsValue, JsValue> {
        let model = self.with_engine(|engine| engine.model().clone())?;
        Ok(model.serialize(&serde_wasm_bindgen::Serializer::json_compatible())?)
    }

    /// Calls `listener` with the new state after every change. Returns the
    /// function that stops it; calling that again does nothing.
    #[wasm_bindgen(unchecked_return_type = "() => void")]
    pub fn subscribe(
        &self,
        #[wasm_bindgen(unchecked_param_type = "(state: EngineState) => void")] listener: JsValue,
    ) -> Result<JsValue, JsValue> {
        self.with_engine(|_| ())?;
        let listener: Function = listener.dyn_into().map_err(|_| {
            error::invalid(&[Invalid {
                key: "listener",
                expected: Expected::Function,
            }])
        })?;
        let id = self.next_listener.get();
        self.next_listener.set(id.wrapping_add(1));
        self.listeners.borrow_mut().push((id, listener));
        let listeners = Rc::clone(&self.listeners);
        let stop = Closure::<dyn FnMut()>::new(move || {
            listeners.borrow_mut().retain(|(each, _)| *each != id);
        });
        Ok(stop.into_js_value())
    }

    /// Drops the engine and its listeners. Every later call is a
    /// `QueryError` whose code is `disposed`; disposing again does nothing.
    pub fn dispose(&self) {
        self.inner.borrow_mut().take();
        self.listeners.borrow_mut().clear();
        self.untold.borrow_mut().clear();
    }
}

impl Engine {
    /// What `read` gives from the engine, or the `disposed` error. Building a
    /// JS value can run JS (an inherited setter can), and that JS can call the
    /// engine, so every JS value, errors included, is built after the borrow
    /// ends.
    fn with_engine<T>(&self, read: impl FnOnce(&matrix_engine::Engine) -> T) -> Result<T, JsValue> {
        let read = self.inner.borrow().as_ref().map(read);
        read.ok_or_else(error::disposed)
    }

    /// Tells every listener of a change, after every borrow of the engine has
    /// ended. Changes are told in the order they were made: one a listener
    /// makes is told after the change being told. A listener that throws is
    /// reported and the others are still told; the caller that changed the
    /// state does not see it.
    fn tell(&self, outcome: Outcome) -> Result<(), JsValue> {
        if outcome == Outcome::Unchanged {
            return Ok(());
        }
        let changed = self.with_engine(|engine| engine.state().clone())?;
        self.untold.borrow_mut().push_back(changed);
        if self.telling.replace(true) {
            return Ok(());
        }
        let told = self.tell_untold();
        self.telling.set(false);
        told
    }

    fn tell_untold(&self) -> Result<(), JsValue> {
        loop {
            let Some(changed) = self.untold.borrow_mut().pop_front() else {
                return Ok(());
            };
            let listeners: Vec<Function> = self
                .listeners
                .borrow()
                .iter()
                .map(|(_, listener)| listener.clone())
                .collect();
            for listener in listeners {
                if self.inner.borrow().is_none() {
                    return Ok(());
                }
                let state = changed.serialize(&serde_wasm_bindgen::Serializer::json_compatible())?;
                if let Err(thrown) = listener.call1(&JsValue::NULL, &state) {
                    report(&thrown);
                }
            }
        }
    }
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
