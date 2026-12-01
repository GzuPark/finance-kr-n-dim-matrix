/// The highest pixel ratio drawn at. A screen of a higher ratio gets this
/// one, scaled up by the browser: past 2 the blocks gain little and the
/// pixels to draw keep growing with the square of the ratio.
pub const MAX_PIXEL_RATIO: f64 = 2.0;

/// The width and height, in pixels, to draw a canvas at. `css` is the size
/// of its content box in CSS pixels, `device` the same box in the screen's
/// pixels when the browser tells it, and `pixel_ratio` the screen's. Within
/// the limit the device size is drawn at as it is, so each pixel of the
/// drawing is one of the screen's. `None` when the canvas has no width or
/// height, as when it is hidden.
pub fn drawing_size(css: [f64; 2], device: Option<[f64; 2]>, pixel_ratio: f64) -> Option<[u32; 2]> {
    if !css.iter().all(|side| side.is_finite() && *side > 0.0) {
        return None;
    }
    let ratio = if pixel_ratio.is_finite() && pixel_ratio > 0.0 {
        pixel_ratio
    } else {
        1.0
    };
    let pixels = match device {
        Some(device) if ratio <= MAX_PIXEL_RATIO => device,
        _ => css.map(|side| side * ratio.min(MAX_PIXEL_RATIO)),
    };
    Some(pixels.map(|side| (side.round() as u32).max(1)))
}
