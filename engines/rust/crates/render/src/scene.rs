use matrix_engine::{Scene, SceneInput};
use wasm_bindgen::JsValue;
use web_sys::HtmlCanvasElement;

use crate::camera::Bounds;
use crate::gl::{self, Frame, Instanced};
use crate::light::LIGHT;
use crate::{camera, instances, mesh, palette};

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
/// drew with; the context stays with the canvas, which the page owns.
pub struct WebGlScene {
    blocks: Instanced,
}

/// The scene of `canvas`, or why there is none. The outer `Err` is what the
/// canvas's `getContext` threw.
pub fn attach(canvas: &HtmlCanvasElement) -> Result<Result<WebGlScene, Unavailable>, JsValue> {
    let mesh = mesh::rounded_box(BLOCK, ROUNDING, ROUNDING_STEPS);
    Ok(gl::context(canvas)?
        .and_then(|gl| Instanced::new(gl, &mesh))
        .map(|blocks| WebGlScene { blocks })
        .ok_or(Unavailable::WebGl2))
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
            .unwrap_or(Bounds {
                low: [-0.5; 3],
                high: [0.5; 3],
            });
        let instances: Vec<f32> = blocks
            .iter()
            .flat_map(|block| block.at.into_iter().chain(palette::color(block.tone)))
            .collect();
        self.blocks.draw(&Frame {
            view_projection: camera::fit(self.blocks.aspect(), &bounds),
            light: LIGHT,
            instances: &instances,
        });
    }
}

/// A length of the model, in cells.
fn cells(units: i32) -> f32 {
    units as f32 / matrix_view::CELL as f32
}
