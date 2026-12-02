use matrix_view::Tone;

use crate::appearance::{Appearance, Background, Theme};

/// The sRGB colour of a tone, each channel in `0.0..=1.0`. The TypeScript
/// engine's `TONE_COLOR`. RUST_ENGINE.md "렌더러" "색의 값".
pub fn color(tone: Tone) -> [f32; 3] {
    let [r, g, b] = match tone {
        Tone::Value => [0x56, 0xB4, 0xE9],
        Tone::Exempt => [0x00, 0x9E, 0x73],
        Tone::Deferred => [0xE6, 0x9F, 0x00],
        Tone::Allowed => [0x9A, 0xA5, 0xB1],
        Tone::Pending => [0xCC, 0x79, 0xA7],
    };
    srgb([r, g, b])
}

/// The colour a filled background paints in `theme`.
pub fn backdrop(theme: Theme) -> [f32; 3] {
    srgb(match theme {
        Theme::Dark => [0x16, 0x1B, 0x22],
        Theme::Light => [0xF6, 0xF8, 0xFA],
    })
}

/// The colour of the lines, and later of the text, in `theme`. It reads
/// on the theme's backdrop, and on a page of the same lightness when the
/// background is transparent.
pub fn ink(theme: Theme) -> [f32; 3] {
    srgb(match theme {
        Theme::Dark => [0xE8, 0xED, 0xF3],
        Theme::Light => [0x1A, 0x22, 0x33],
    })
}

/// How opaque the frame and the axis bars are in a theme: the TypeScript
/// engine's `THEME_COLORS` axes look. RUST_ENGINE.md "틀과 축 막대".
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct AxesLook {
    /// The frame's edges.
    pub frame: f32,
    /// A bar at the corner, and the ball there.
    pub near: f32,
    /// A bar at its far end.
    pub far: f32,
}

/// How opaque the frame and the axis bars are in `theme`.
pub fn axes(theme: Theme) -> AxesLook {
    match theme {
        Theme::Dark => AxesLook {
            frame: 0.08,
            near: 0.7,
            far: 0.35,
        },
        Theme::Light => AxesLook {
            frame: 0.1,
            near: 0.55,
            far: 0.28,
        },
    }
}

/// The colour of the selected cell's outline in `theme`: the TypeScript
/// engine's `THEME_COLORS.selected`. Under deuteranopia the dark theme's red
/// comes within 0.097 (OKLab) of the deferred tone, so the outline's
/// thickness, not only its colour, sets it apart from the block.
/// RUST_ENGINE.md "색의 값".
pub fn selected(theme: Theme) -> [f32; 3] {
    srgb(match theme {
        Theme::Dark => [0xFF, 0x3B, 0x3B],
        Theme::Light => [0xD4, 0x00, 0x1A],
    })
}

/// The colour a hovered block of `color` is drawn in: 30% of the way
/// toward white.
pub fn hovered(color: [f32; 3]) -> [f32; 3] {
    color.map(|c| c + (1.0 - c) * 0.3)
}

/// The colour of the text on a block of any tone: the TypeScript engine's
/// `TONE_INK`. It does not change with the light, the camera or the hover.
/// RUST_ENGINE.md "정면의 칸 글자".
pub fn lettering() -> [f32; 3] {
    srgb([0x0D, 0x15, 0x20])
}

/// The light rim drawn round the text on a block: the TypeScript engine's
/// `LETTERING_HALO`. The lit face ranges from near black to light as the
/// view turns, so no one ink reads on it from every side; the text reads on
/// its rim instead, whatever the light. RUST_ENGINE.md "정면의 칸 글자".
pub fn halo() -> [f32; 3] {
    srgb([0xE8, 0xED, 0xF3])
}

/// The colour the canvas is cleared to before the blocks, with its alpha:
/// see-through for a transparent background, the theme's backdrop for a
/// filled one.
pub fn clear(appearance: Appearance) -> [f32; 4] {
    match appearance.background {
        Background::Transparent => [0.0; 4],
        Background::Filled => {
            let [r, g, b] = backdrop(appearance.theme);
            [r, g, b, 1.0]
        }
    }
}

fn srgb(channels: [u8; 3]) -> [f32; 3] {
    channels.map(|channel| f32::from(channel) / 255.0)
}
