use wasm_bindgen::JsCast;
use web_sys::{CanvasRenderingContext2d, Document, HtmlCanvasElement};

use crate::fit::{self, Label};

/// The fonts letters are drawn in: the browser's, so Hangul needs no font
/// in the wasm.
const FAMILY: &str =
    r#""Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", system-ui, sans-serif"#;

/// A text written on a canvas of its own, to put on the screen as a
/// texture.
pub(crate) struct Written {
    pub canvas: HtmlCanvasElement,
    pub label: Label,
}

/// `text` written in white on a new canvas of `document`, `height` pixels
/// high and as wide as the text, measured by the canvas. `None` where the
/// page gives no 2D canvas.
pub(crate) fn write(document: &Document, text: &str, height: f32) -> Option<Written> {
    let canvas: HtmlCanvasElement = document.create_element("canvas").ok()?.unchecked_into();
    let context: CanvasRenderingContext2d = canvas.get_context("2d").ok()??.unchecked_into();
    let label = fit::label(text, height, |text, font| {
        context.set_font(&font_of(font));
        context
            .measure_text(text)
            .map_or(0.0, |metrics| metrics.width() as f32)
    });
    canvas.set_width(label.width);
    canvas.set_height(label.height);
    // A canvas forgets its font and colour when its size is set.
    context.set_font(&font_of(label.font));
    context.set_fill_style_str("#ffffff");
    context.set_text_baseline("middle");
    context
        .fill_text(text, f64::from(label.left), f64::from(label.height) / 2.0)
        .ok()?;
    Some(Written { canvas, label })
}

fn font_of(size: f32) -> String {
    format!("600 {size}px {FAMILY}")
}
