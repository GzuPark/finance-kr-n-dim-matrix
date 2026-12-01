use std::cell::RefCell;
use std::rc::Rc;

use matrix_engine::{Scene, SceneInput};
use wasm_bindgen::closure::Closure;
use wasm_bindgen::{JsCast, JsValue};
use web_sys::{
    HtmlCanvasElement, ResizeObserver, ResizeObserverBoxOptions, ResizeObserverEntry,
    ResizeObserverOptions, Window,
};

use crate::camera::{Bounds, Camera};
use crate::gl::{self, Frame, Instanced};
use crate::light::LIGHT;
use crate::{camera, canvas, instances, mesh, palette};

/// The side of a block, in cells, and the radius of its rounded edges.
const BLOCK: f32 = 0.8;
const ROUNDING: f32 = 0.1;
const ROUNDING_STEPS: u16 = 4;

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
    /// Absent without a browser window, as in Node, or without
    /// `ResizeObserver`.
    _size: Option<SizeWatch>,
}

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
    blocks: Instanced,
    /// Per block, its centre then its colour.
    instances: Vec<f32>,
    bounds: Bounds,
    /// The canvas's `width` and `height` before drawing sized them.
    attributes: [u32; 2],
    /// The sides held in CSS, each with its inline value before; `None`
    /// until the first size is known.
    pinned: Option<Vec<(&'static str, String)>>,
}

/// The scene of `canvas`, or why there is none. The outer `Err` is what the
/// canvas's `getContext` threw. Without a way to watch the canvas's size, a
/// browser without `ResizeObserver` or Node, it draws at the canvas's
/// attributes.
pub fn attach(canvas: &HtmlCanvasElement) -> Result<Result<WebGlScene, Unavailable>, JsValue> {
    let mesh = mesh::rounded_box(BLOCK, ROUNDING, ROUNDING_STEPS);
    let Some(blocks) = gl::context(canvas)?.and_then(|gl| Instanced::new(gl, &mesh)) else {
        return Ok(Err(Unavailable::WebGl2));
    };
    let drawing = Rc::new(RefCell::new(Drawing {
        canvas: canvas.clone(),
        blocks,
        instances: Vec::new(),
        bounds: camera::bounds(None, &[]),
        attributes: [canvas.width(), canvas.height()],
        pinned: None,
    }));
    let size = web_sys::window().and_then(|_| SizeWatch::new(canvas, &drawing).ok());
    Ok(Ok(WebGlScene {
        drawing,
        _size: size,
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
    ) -> Result<SizeWatch, JsValue> {
        let watched = Rc::clone(drawing);
        let drawing = Rc::clone(drawing);
        let resized = Closure::<dyn FnMut(js_sys::Array)>::new(move |entries: js_sys::Array| {
            if let Some(entry) = entries.iter().last() {
                drawing.borrow_mut().resize(entry.unchecked_ref());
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

impl Drawing {
    /// Sizes the drawing buffer to the canvas's content box, as `entry`
    /// tells it, at the screen's pixel ratio, then draws. A canvas without
    /// width or height, as a hidden one, is left as it is.
    fn resize(&mut self, entry: &ResizeObserverEntry) {
        let window = web_sys::window();
        let ratio = window.as_ref().map_or(1.0, Window::device_pixel_ratio);
        let content = entry.content_rect();
        let css = [content.width(), content.height()];
        let Some([width, height]) = canvas::drawing_size(css, device_pixels(entry), ratio) else {
            return;
        };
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
        self.draw();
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

    fn draw(&self) {
        self.blocks.draw(&Frame {
            view_projection: Camera::start(self.blocks.aspect(), &self.bounds)
                .matrix(self.blocks.aspect(), &self.bounds),
            light: LIGHT,
            instances: &self.instances,
        });
    }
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

impl Scene for WebGlScene {
    fn apply(&mut self, input: SceneInput<'_>) {
        let blocks = instances::blocks(
            input
                .model
                .cells()
                .iter()
                .map(|cell| (cell.at(), cell.look())),
        );
        let frame = input.model.frame().map(|frame| Bounds {
            low: frame.low().map(cells),
            high: frame.high().map(cells),
        });
        let bounds = camera::bounds(frame, &blocks);
        let mut drawing = self.drawing.borrow_mut();
        drawing.instances = blocks
            .iter()
            .flat_map(|block| block.at.into_iter().chain(palette::color(block.tone)))
            .collect();
        drawing.bounds = bounds;
        drawing.draw();
    }

    /// The camera always sits where it starts, so there is nothing to put
    /// back yet.
    fn reset_camera(&mut self) {}
}

/// A length of the model, in cells.
fn cells(units: i32) -> f32 {
    units as f32 / matrix_view::CELL as f32
}
