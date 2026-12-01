/// The highest pixel ratio drawn at. A screen of a higher ratio gets this
/// one, scaled up by the browser: past 2 the blocks gain little and the
/// pixels to draw keep growing with the square of the ratio.
pub const MAX_PIXEL_RATIO: f64 = 2.0;

/// The width and height, in pixels, to draw a canvas of `css` size (width,
/// height in CSS pixels) at on a screen of `pixel_ratio`. `None` when the
/// canvas has no width or height, as when it is hidden.
pub fn drawing_size(css: [f64; 2], pixel_ratio: f64) -> Option<[u32; 2]> {
    if !css.iter().all(|side| side.is_finite() && *side > 0.0) {
        return None;
    }
    let ratio = if pixel_ratio.is_finite() && pixel_ratio > 0.0 {
        pixel_ratio.min(MAX_PIXEL_RATIO)
    } else {
        1.0
    };
    Some(css.map(|side| ((side * ratio).round() as u32).max(1)))
}
