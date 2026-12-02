use matrix_view::Tone;

use crate::appearance::{Appearance, Background, Theme};

/// The sRGB colour of a tone, each channel in `0.0..=1.0`. Five of the
/// Okabe-Ito colours, the five that stay furthest apart under protanopia,
/// deuteranopia and tritanopia.
/// RUST_ENGINE.md "렌더러" "색의 값".
pub fn color(tone: Tone) -> [f32; 3] {
    let [r, g, b] = match tone {
        Tone::Value => [0x56, 0xB4, 0xE9],
        Tone::Exempt => [0xF0, 0xE4, 0x42],
        Tone::Deferred => [0xE6, 0x9F, 0x00],
        Tone::Allowed => [0x00, 0x72, 0xB2],
        Tone::Pending => [0xD5, 0x5E, 0x00],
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
        Theme::Dark => [0xE6, 0xED, 0xF3],
        Theme::Light => [0x1F, 0x23, 0x28],
    })
}

/// The colour of the selected cell's outline in `theme`: a red that stands
/// apart from the blocks' colours and from the hover outline's ink. As the
/// TypeScript engine's `THEME_COLORS.selected`.
pub fn selected(theme: Theme) -> [f32; 3] {
    srgb(match theme {
        Theme::Dark => [0xFF, 0x3B, 0x3B],
        Theme::Light => [0xD4, 0x00, 0x1A],
    })
}

/// The colour of text on `behind`: black or white, whichever stands out
/// more against it by WCAG 2's contrast. One of the two is always at least
/// 4.58 to 1, above the 4.5 text needs. RUST_ENGINE.md "정면의 칸 글자".
pub fn lettering(behind: [f32; 3]) -> [f32; 3] {
    let light = luminance(behind);
    let on_white = 1.05 / (light + 0.05);
    let on_black = (light + 0.05) / 0.05;
    if on_white >= on_black {
        [1.0; 3]
    } else {
        [0.0; 3]
    }
}

/// The relative luminance of an sRGB colour, as WCAG 2 defines it.
fn luminance(rgb: [f32; 3]) -> f32 {
    let [r, g, b] = rgb.map(|channel| {
        if channel <= 0.04045 {
            channel / 12.92
        } else {
            ((channel + 0.055) / 1.055).powf(2.4)
        }
    });
    0.2126 * r + 0.7152 * g + 0.0722 * b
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

/// What colour a text takes: one fixed colour, or black or white,
/// whichever reads on a block of the given sRGB colour as the camera sees
/// it lit. RUST_ENGINE.md "정면의 칸 글자".
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Ink {
    Fixed([f32; 3]),
    On([f32; 3]),
}

impl Ink {
    /// The colour of the text on the face with the unit `normal`, seen
    /// from the unit direction `eye`.
    pub fn seen(&self, normal: [f32; 3], eye: [f32; 3]) -> [f32; 3] {
        match *self {
            Ink::Fixed(ink) => ink,
            Ink::On(block) => lettering(crate::light::LIGHT.lit(block, normal, eye)),
        }
    }
}
