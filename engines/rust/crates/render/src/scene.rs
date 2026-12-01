use matrix_engine::{Scene, SceneInput};
use wasm_bindgen::JsValue;
use web_sys::{HtmlCanvasElement, WebGl2RenderingContext};

use crate::gl;

/// Why a canvas cannot be drawn on. RUST_ENGINE.md "렌더러" "3D를 쓸 수
/// 없음".
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Unavailable {
    /// The browser gives no WebGL2 context for the canvas, or a lost one.
    WebGl2,
}

/// The scene drawn with WebGL2 on one canvas. Dropping it frees what it
/// drew with; the context stays with the canvas, which the page owns.
pub struct WebGlScene {
    gl: WebGl2RenderingContext,
}

/// The scene of `canvas`, or why there is none. The outer `Err` is what the
/// canvas's `getContext` threw.
pub fn attach(canvas: &HtmlCanvasElement) -> Result<Result<WebGlScene, Unavailable>, JsValue> {
    Ok(gl::context(canvas)?
        .map(|gl| WebGlScene { gl })
        .ok_or(Unavailable::WebGl2))
}

impl Scene for WebGlScene {
    fn apply(&mut self, _input: SceneInput<'_>) {
        gl::clear(&self.gl);
    }
}
