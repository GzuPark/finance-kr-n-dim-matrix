use std::cell::RefCell;
use std::rc::Rc;

use matrix_engine::{Scene, SceneInput};
use wasm_bindgen::closure::Closure;
use wasm_bindgen::{JsCast, JsValue};
use web_sys::{HtmlCanvasElement, ResizeObserver};

use crate::camera::Bounds;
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
    /// Absent without a browser window, as in Node.
    _size: Option<SizeWatch>,
}

/// Draws again whenever the canvas's size changes, until dropped.
struct SizeWatch {
    observer: ResizeObserver,
    _resized: Closure<dyn FnMut()>,
}

/// What a frame is drawn from: the canvas, what WebGL2 holds, and the last
/// picture applied, kept to draw again when the canvas's size changes.
struct Drawing {
    canvas: HtmlCanvasElement,
    blocks: Instanced,
    /// Per block, its centre then its colour.
    instances: Vec<f32>,
    bounds: Bounds,
    pinned: bool,
}

/// The scene of `canvas`, or why there is none. The outer `Err` is what the
/// canvas's `getContext` or the browser's `ResizeObserver` threw.
pub fn attach(canvas: &HtmlCanvasElement) -> Result<Result<WebGlScene, Unavailable>, JsValue> {
    let mesh = mesh::rounded_box(BLOCK, ROUNDING, ROUNDING_STEPS);
    let Some(blocks) = gl::context(canvas)?.and_then(|gl| Instanced::new(gl, &mesh)) else {
        return Ok(Err(Unavailable::WebGl2));
    };
    let drawing = Rc::new(RefCell::new(Drawing {
        canvas: canvas.clone(),
        blocks,
        instances: Vec::new(),
        bounds: UNIT,
        pinned: false,
    }));
    let size = match web_sys::window() {
        Some(_) => Some(SizeWatch::new(canvas, &drawing)?),
        None => None,
    };
    Ok(Ok(WebGlScene {
        drawing,
        _size: size,
    }))
}

impl SizeWatch {
    /// Watches the size of `canvas` and draws `drawing` again at each new
    /// size. The browser tells the first size soon after `observe`, and
    /// tells a hidden canvas's once it shows.
    fn new(
        canvas: &HtmlCanvasElement,
        drawing: &Rc<RefCell<Drawing>>,
    ) -> Result<SizeWatch, JsValue> {
        let drawing = Rc::clone(drawing);
        let resized = Closure::<dyn FnMut()>::new(move || drawing.borrow_mut().resize());
        let observer = ResizeObserver::new(resized.as_ref().unchecked_ref())?;
        observer.observe(canvas);
        Ok(SizeWatch {
            observer,
            _resized: resized,
        })
    }
}

impl Drop for SizeWatch {
    fn drop(&mut self) {
        self.observer.disconnect();
    }
}

/// The bounds drawn at before the model gives any.
const UNIT: Bounds = Bounds {
    low: [-0.5; 3],
    high: [0.5; 3],
};

impl Drawing {
    /// Sizes the drawing buffer to the canvas's CSS size at the screen's
    /// pixel ratio, then draws. A canvas without width or height, as a
    /// hidden one, is left as it is.
    fn resize(&mut self) {
        let ratio = web_sys::window().map_or(1.0, |window| window.device_pixel_ratio());
        let css = [self.canvas.client_width(), self.canvas.client_height()].map(f64::from);
        let Some([width, height]) = canvas::drawing_size(css, ratio) else {
            return;
        };
        if !self.pinned {
            self.pinned = true;
            pin_unstyled_size(&self.canvas);
        }
        if self.canvas.width() != width {
            self.canvas.set_width(width);
        }
        if self.canvas.height() != height {
            self.canvas.set_height(height);
        }
        self.draw();
    }

    fn draw(&self) {
        self.blocks.draw(&Frame {
            view_projection: camera::fit(self.blocks.aspect(), &self.bounds),
            light: LIGHT,
            instances: &self.instances,
        });
    }
}

/// A canvas the page gives no CSS size takes its size on the page from its
/// `width` and `height`, which `resize` sets at the pixel ratio, so each
/// resize would grow it again. Each side that follows its attribute is held
/// in CSS at the size it has now. A canvas sized by CSS is left to follow
/// the page.
fn pin_unstyled_size(canvas: &HtmlCanvasElement) {
    let style = canvas.style();
    let before = canvas.client_width();
    let width = canvas.width();
    canvas.set_width(width.saturating_add(1));
    if canvas.client_width() != before {
        let _ = style.set_property("width", &format!("{before}px"));
    }
    canvas.set_width(width);
    let before = canvas.client_height();
    let height = canvas.height();
    canvas.set_height(height.saturating_add(1));
    if canvas.client_height() != before {
        let _ = style.set_property("height", &format!("{before}px"));
    }
    canvas.set_height(height);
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
        let bounds = input
            .model
            .frame()
            .map(|frame| Bounds {
                low: frame.low().map(cells),
                high: frame.high().map(cells),
            })
            .or_else(|| Bounds::around(&blocks))
            .unwrap_or(UNIT);
        let mut drawing = self.drawing.borrow_mut();
        drawing.instances = blocks
            .iter()
            .flat_map(|block| block.at.into_iter().chain(palette::color(block.tone)))
            .collect();
        drawing.bounds = bounds;
        drawing.draw();
    }
}

/// A length of the model, in cells.
fn cells(units: i32) -> f32 {
    units as f32 / matrix_view::CELL as f32
}
