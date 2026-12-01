use wasm_bindgen::JsCast;
use web_sys::{HtmlCanvasElement, WebGl2RenderingContext};

/// The WebGL2 context of `canvas`, or `None` when the browser gives none or
/// gives one already lost.
pub(crate) fn context(canvas: &HtmlCanvasElement) -> Option<WebGl2RenderingContext> {
    let context = canvas.get_context("webgl2").ok()??;
    let gl = context.dyn_into::<WebGl2RenderingContext>().ok()?;
    (!gl.is_context_lost()).then_some(gl)
}

/// Clears the canvas to transparent, so the page behind it shows through.
pub(crate) fn clear(gl: &WebGl2RenderingContext) {
    gl.clear_color(0.0, 0.0, 0.0, 0.0);
    gl.clear(WebGl2RenderingContext::COLOR_BUFFER_BIT | WebGl2RenderingContext::DEPTH_BUFFER_BIT);
}
