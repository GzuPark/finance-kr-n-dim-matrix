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

/// The one colour a filled background paints in `theme` where it cannot
/// paint its fade: the TypeScript engine's `background.flat`.
pub fn backdrop(theme: Theme) -> [f32; 3] {
    srgb(match theme {
        Theme::Dark => [0x11, 0x15, 0x1C],
        Theme::Light => [0xF3, 0xF6, 0xFA],
    })
}

/// A filled background's fade from top to bottom and the glow over it: the
/// TypeScript engine's `background` colours of `THEME_COLORS`.
struct Fade {
    top: [u8; 3],
    bottom: [u8; 3],
    glow: [u8; 3],
    /// How opaque the glow is at its middle. It thins to nothing at its rim.
    glow_alpha: f32,
}

fn fade(theme: Theme) -> Fade {
    match theme {
        Theme::Dark => Fade {
            top: [0x16, 0x21, 0x3A],
            bottom: [0x05, 0x07, 0x0B],
            glow: [70, 100, 190],
            glow_alpha: 0.28,
        },
        Theme::Light => Fade {
            top: [0xFF, 0xFF, 0xFF],
            bottom: [0xE6, 0xEB, 0xF3],
            glow: [255, 255, 255],
            glow_alpha: 0.9,
        },
    }
}

/// Where the glow is centred and how far it reaches, as shares of the
/// canvas's width and height, as the TypeScript engine's `background.ts`
/// draws it on a square stretched over the canvas.
const GLOW_CENTRE: [f32; 2] = [0.5, 0.52];
const GLOW_RADIUS: f32 = 0.55;

/// The sRGB colour a filled background paints at `[x, y]`, across and down
/// from the canvas's top left corner as shares of its width and height: a
/// fade from top to bottom, with a glow over it that is opaque by
/// `glow_alpha` at its middle and thins evenly to nothing at its rim.
pub fn backdrop_at(theme: Theme, [x, y]: [f32; 2]) -> [f32; 3] {
    let Fade {
        top,
        bottom,
        glow,
        glow_alpha,
    } = fade(theme);
    let [gx, gy] = GLOW_CENTRE;
    let reach = ((x - gx).hypot(y - gy) / GLOW_RADIUS).min(1.0);
    let alpha = glow_alpha * (1.0 - reach);
    let mut out = [0.0; 3];
    for (((out, top), bottom), glow) in out
        .iter_mut()
        .zip(srgb(top))
        .zip(srgb(bottom))
        .zip(srgb(glow))
    {
        let faded = top + (bottom - top) * y;
        *out = faded * (1.0 - alpha) + glow * alpha;
    }
    out
}

/// The 4 × 4 ordered dither: how far up each pixel of a tile rounds, in
/// sixteenths of a byte.
const BAYER: [[u8; 4]; 4] = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];

/// `backdrop_at` painted on a square of `side` pixels each way, sampled at
/// each pixel's middle: RGBA bytes, row by row from the top, opaque. Each
/// pixel rounds up or down by the ordered dither, so a few pixels together
/// keep the fade finer than a byte and it shows no bands, as Chromium
/// dithers the TypeScript engine's gradient.
pub fn backdrop_image(theme: Theme, side: usize) -> Vec<u8> {
    let middle = |index: usize| (index as f32 + 0.5) / side as f32;
    let mut image = Vec::with_capacity(side * side * 4);
    for (row, bayer) in (0..side).zip(BAYER.iter().cycle()) {
        for (column, &step) in (0..side).zip(bayer.iter().cycle()) {
            let up = (f32::from(step) + 0.5) / 16.0;
            let colour = backdrop_at(theme, [middle(column), middle(row)]);
            image.extend(colour.map(|c| (c * 255.0 + up).floor().min(255.0) as u8));
            image.push(u8::MAX);
        }
    }
    image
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

/// The colour a hovered block of `color` is drawn in: halfway toward white
/// in linear light, as the TypeScript engine's `highlight.ts` lerps it.
pub fn hovered(color: [f32; 3]) -> [f32; 3] {
    color.map(|c| {
        let light = to_linear(c);
        to_srgb(light + (1.0 - light) * 0.5)
    })
}

fn to_linear(channel: f32) -> f32 {
    if channel <= 0.04045 {
        channel / 12.92
    } else {
        ((channel + 0.055) / 1.055).powf(2.4)
    }
}

fn to_srgb(light: f32) -> f32 {
    if light <= 0.003_130_8 {
        light * 12.92
    } else {
        1.055 * light.powf(1.0 / 2.4) - 0.055
    }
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
