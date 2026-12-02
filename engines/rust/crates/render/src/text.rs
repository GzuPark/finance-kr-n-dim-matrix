use wasm_bindgen::JsCast;
use web_sys::{CanvasRenderingContext2d, Document, HtmlCanvasElement};

use crate::fit::cell::{self, Lettering};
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
    let (canvas, context) = blank(document)?;
    let label = fit::label(text, height, measure(&context));
    canvas.set_width(label.width);
    canvas.set_height(label.height);
    // A canvas forgets its font and colour when its size is set.
    ready(&context, label.font);
    context
        .fill_text(text, f64::from(label.left), f64::from(label.height) / 2.0)
        .ok()?;
    Some(Written { canvas, label })
}

/// A cell's text, its footnote numbers joined by commas, and whether it is
/// on a block and so ringed in the light rim it reads on whatever the
/// light. RUST_ENGINE.md "정면의 칸 글자".
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Words {
    pub text: String,
    pub marks: String,
    pub ringed: bool,
}

/// How wide the rim round a cell's text is, as a share of the font size:
/// the TypeScript engine's `HALO_WIDTH`. Half of it lies outside the
/// letters.
const HALO_WIDTH: f32 = 0.2;

/// A cell's text and its footnote numbers written in white on a new square
/// canvas of `document`, `side` pixels wide, as `cell::lettering` fits
/// them. A ringed text is first ringed in black, all of it before any of
/// it is filled, for the shader to colour the rim apart from the letters.
/// `None` where the page gives no 2D canvas.
pub(crate) fn write_cell(
    document: &Document,
    words: &Words,
    side: u32,
) -> Option<HtmlCanvasElement> {
    let Words {
        text,
        marks,
        ringed,
    } = words;
    let (canvas, context) = blank(document)?;
    let middle = f64::from(side) / 2.0;
    let fitted: Lettering = cell::lettering(text, marks, side as f32, measure(&context));
    canvas.set_width(side);
    canvas.set_height(side);
    ready(&context, fitted.font);
    let sized = |size: f32| {
        context.set_font(&font_of(size));
        context.set_line_width(f64::from(size * HALO_WIDTH));
    };
    let write = |draw: &dyn Fn(&str, f64, f64) -> Result<(), wasm_bindgen::JsValue>| {
        sized(fitted.font);
        draw(text, f64::from(fitted.left), middle).ok()?;
        if !marks.is_empty() {
            sized(fitted.mark_font);
            draw(
                marks,
                f64::from(fitted.mark_left),
                middle - f64::from(fitted.mark_rise),
            )
            .ok()?;
        }
        Some(())
    };
    if *ringed {
        context.set_stroke_style_str("#000000");
        context.set_line_join("round");
        let _ = write(&|line, x, y| context.stroke_text(line, x, y));
    }
    write(&|line, x, y| context.fill_text(line, x, y))?;
    Some(canvas)
}

/// A new canvas of `document` and its 2D context, or `None` where the page
/// gives none.
fn blank(document: &Document) -> Option<(HtmlCanvasElement, CanvasRenderingContext2d)> {
    let canvas: HtmlCanvasElement = document.create_element("canvas").ok()?.unchecked_into();
    let context = canvas.get_context("2d").ok()??.unchecked_into();
    Some((canvas, context))
}

/// How wide `context` writes a text at a font size.
fn measure(context: &CanvasRenderingContext2d) -> impl Fn(&str, f32) -> f32 + '_ {
    |text, font| {
        context.set_font(&font_of(font));
        context
            .measure_text(text)
            .map_or(0.0, |metrics| metrics.width() as f32)
    }
}

/// Sets `context` to write white letters `font` pixels big, centred up and
/// down on where they are written.
fn ready(context: &CanvasRenderingContext2d, font: f32) {
    context.set_font(&font_of(font));
    context.set_fill_style_str("#ffffff");
    context.set_text_baseline("middle");
}

fn font_of(size: f32) -> String {
    format!("600 {size}px {FAMILY}")
}
