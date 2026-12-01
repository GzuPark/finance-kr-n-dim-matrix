use wasm_bindgen::JsCast;
use web_sys::{HtmlCanvasElement, WebGl2RenderingContext};

/// The WebGL2 context of `canvas`, or `None` when the browser gives none or
/// gives one already lost. `getContext("webgl2")` gives a WebGL2 context or
/// `null`, so the context is not checked with `instanceof`, which fails for a
/// canvas of another realm such as an iframe.
pub(crate) fn context(canvas: &HtmlCanvasElement) -> Option<WebGl2RenderingContext> {
    let gl: WebGl2RenderingContext = canvas.get_context("webgl2").ok()??.unchecked_into();
    (!gl.is_context_lost()).then_some(gl)
}

/// Clears the canvas to transparent, so the page behind it shows through.
pub(crate) fn clear(gl: &WebGl2RenderingContext) {
    gl.clear_color(0.0, 0.0, 0.0, 0.0);
    gl.clear(WebGl2RenderingContext::COLOR_BUFFER_BIT | WebGl2RenderingContext::DEPTH_BUFFER_BIT);
}
