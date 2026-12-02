use matrix_render::appearance::Theme;
use matrix_render::palette::{
    backdrop, backdrop_at, backdrop_image, color, hovered, ink, lettering,
};
use matrix_view::Tone;

/// Every tone. The match fails to compile when a tone is added, so this
/// list cannot miss one.
fn tones() -> [Tone; 5] {
    let all = [
        Tone::Value,
        Tone::Exempt,
        Tone::Deferred,
        Tone::Allowed,
        Tone::Pending,
    ];
    for tone in all {
        match tone {
            Tone::Value | Tone::Exempt | Tone::Deferred | Tone::Allowed | Tone::Pending => {}
        }
    }
    all
}

fn linear(channel: f32) -> f32 {
    if channel <= 0.04045 {
        channel / 12.92
    } else {
        ((channel + 0.055) / 1.055).powf(2.4)
    }
}

fn bytes(rgb: [f32; 3]) -> [u8; 3] {
    rgb.map(|channel| (channel * 255.0).round() as u8)
}

#[test]
fn every_tone_has_a_colour_in_the_srgb_range() {
    for tone in tones() {
        let rgb = color(tone);
        assert!(
            rgb.iter().all(|c| (0.0..=1.0).contains(c)),
            "{tone:?} {rgb:?}"
        );
    }
}

#[test]
fn every_tone_has_the_typescript_engines_colour() {
    for (tone, expected) in [
        (Tone::Value, [0x56, 0xB4, 0xE9]),
        (Tone::Exempt, [0x00, 0x9E, 0x73]),
        (Tone::Deferred, [0xE6, 0x9F, 0x00]),
        (Tone::Allowed, [0x9A, 0xA5, 0xB1]),
        (Tone::Pending, [0xCC, 0x79, 0xA7]),
    ] {
        assert_eq!(bytes(color(tone)), expected, "{tone:?}");
    }
}

/// The relative luminance of an sRGB colour, as WCAG 2 defines it.
fn luminance(rgb: [f32; 3]) -> f32 {
    let [r, g, b] = rgb.map(linear);
    0.2126 * r + 0.7152 * g + 0.0722 * b
}

#[test]
fn the_dark_backdrop_is_darker_than_the_light_one() {
    assert!(luminance(backdrop(Theme::Dark)) < luminance(backdrop(Theme::Light)));
}

#[test]
fn each_theme_has_the_typescript_engines_flat_backdrop() {
    assert_eq!(bytes(backdrop(Theme::Dark)), [0x11, 0x15, 0x1C]);
    assert_eq!(bytes(backdrop(Theme::Light)), [0xF3, 0xF6, 0xFA]);
}

/// Points of the canvas, across and down from its top left corner as
/// shares of its width and height.
const POINTS: [[f32; 2]; 12] = [
    [0.02, 0.02],
    [0.5, 0.02],
    [0.98, 0.02],
    [0.02, 0.5],
    [0.5, 0.5],
    [0.98, 0.5],
    [0.5, 0.3],
    [0.3, 0.52],
    [0.02, 0.98],
    [0.5, 0.98],
    [0.98, 0.98],
    [0.25, 0.75],
];

// The bytes the TypeScript engine shows at `POINTS` of a filled canvas with
// no blocks, read in Chromium (ego lite) with #198.

#[test]
fn a_filled_backdrop_shows_what_the_typescript_engine_draws() {
    for (theme, expected) in [
        (
            Theme::Dark,
            [
                [22, 32, 57],
                [23, 34, 60],
                [22, 32, 57],
                [15, 23, 40],
                [28, 41, 76],
                [15, 23, 40],
                [27, 38, 68],
                [23, 33, 61],
                [6, 8, 12],
                [8, 12, 21],
                [6, 8, 12],
                [15, 23, 40],
            ],
        ),
        (
            Theme::Light,
            [
                [254, 254, 254],
                [254, 254, 254],
                [254, 254, 255],
                [244, 246, 249],
                [253, 254, 254],
                [244, 246, 249],
                [252, 252, 253],
                [249, 250, 252],
                [231, 236, 243],
                [234, 238, 245],
                [231, 236, 243],
                [243, 245, 249],
            ],
        ),
    ] {
        let mut wrong = Vec::new();
        for (point, expected) in POINTS.into_iter().zip(expected) {
            let got = bytes(backdrop_at(theme, point));
            if got.iter().zip(expected).any(|(&a, b)| a.abs_diff(b) > 1) {
                wrong.push(format!("{point:?}: {got:?}, not {expected:?}"));
            }
        }
        assert!(wrong.is_empty(), "{theme:?} {wrong:#?}");
    }
}

#[test]
fn a_backdrop_image_keeps_its_fade_finer_than_a_byte_over_a_few_pixels() {
    // Rounding each pixel alone leaves steps a byte apart, which show as
    // bands across the fade. Over a tile of 4 × 4 pixels the image keeps
    // the colour within a quarter of a byte, as Chromium dithers the
    // TypeScript engine's gradient.
    const SIDE: usize = 512;
    const TILE: usize = 4;
    for theme in [Theme::Dark, Theme::Light] {
        let image = backdrop_image(theme, SIDE);
        let mut worst: f32 = 0.0;
        for top in (0..SIDE).step_by(TILE * 8) {
            for left in (0..SIDE).step_by(TILE * 8) {
                let mut sum = [0.0_f32; 3];
                let mut exact = [0.0_f32; 3];
                for row in top..top + TILE {
                    for column in left..left + TILE {
                        let at = (row * SIDE + column) * 4;
                        let pixel = image.get(at..at + 3).expect("in the image");
                        let middle = |index: usize| (index as f32 + 0.5) / SIDE as f32;
                        let colour = backdrop_at(theme, [middle(column), middle(row)]);
                        for ((sum, exact), (&byte, channel)) in
                            sum.iter_mut().zip(&mut exact).zip(pixel.iter().zip(colour))
                        {
                            *sum += f32::from(byte);
                            *exact += channel * 255.0;
                        }
                    }
                }
                for (sum, exact) in sum.into_iter().zip(exact) {
                    worst = worst.max((sum - exact).abs() / (TILE * TILE) as f32);
                }
            }
        }
        assert!(worst <= 0.25, "{theme:?}: {worst} of a byte");
    }
}

fn contrast(a: [f32; 3], b: [f32; 3]) -> f32 {
    let (a, b) = (luminance(a), luminance(b));
    (a.max(b) + 0.05) / (a.min(b) + 0.05)
}

#[test]
fn each_theme_has_the_typescript_engines_label_colour() {
    assert_eq!(bytes(ink(Theme::Dark)), [0xE8, 0xED, 0xF3]);
    assert_eq!(bytes(ink(Theme::Light)), [0x1A, 0x22, 0x33]);
}

#[test]
fn the_ink_of_each_theme_reads_on_its_backdrop_as_text_must() {
    for theme in [Theme::Dark, Theme::Light] {
        match theme {
            Theme::Dark | Theme::Light => {}
        }
        // The flat colour, and the painted fade at its corners, its middle
        // and the middle of its glow.
        let painted = [
            [0.0, 0.0],
            [1.0, 0.0],
            [0.0, 1.0],
            [1.0, 1.0],
            [0.5, 0.0],
            [0.5, 1.0],
            [0.5, 0.52],
        ]
        .map(|at| backdrop_at(theme, at));
        for colour in std::iter::once(backdrop(theme)).chain(painted) {
            let ratio = contrast(ink(theme), colour);
            assert!(ratio >= 4.5, "{theme:?} on {colour:?}: {ratio:.2}");
        }
    }
}

#[test]
fn the_text_on_a_block_of_every_tone_reads_and_reads_better_than_white() {
    for tone in tones() {
        let own = contrast(lettering(), color(tone));
        assert!(own >= 4.5, "{tone:?}: {own:.2}");
        assert!(own >= contrast([1.0; 3], color(tone)), "{tone:?}");
    }
}

#[test]
fn the_text_on_a_block_is_the_typescript_engines_dark_ink() {
    assert_eq!(bytes(lettering()), [0x0D, 0x15, 0x20]);
}

#[test]
fn the_frame_and_the_bars_fade_as_the_typescript_engine_s_do_in_each_theme() {
    use matrix_render::palette::{AxesLook, axes};
    assert_eq!(
        axes(Theme::Dark),
        AxesLook {
            frame: 0.08,
            near: 0.7,
            far: 0.35
        }
    );
    assert_eq!(
        axes(Theme::Light),
        AxesLook {
            frame: 0.1,
            near: 0.55,
            far: 0.28
        }
    );
}

#[test]
fn the_text_on_a_block_reads_on_its_rim_as_text_must_whatever_the_light() {
    use matrix_render::palette::halo;
    assert_eq!(
        bytes(halo()),
        [0xE8, 0xED, 0xF3],
        "the TypeScript engine's LETTERING_HALO"
    );
    let ratio = contrast(lettering(), halo());
    assert!(ratio >= 4.5, "{ratio:.2}");
}

#[test]
fn a_hovered_block_is_halfway_to_white_in_light_as_the_typescript_engines_is() {
    for tone in tones() {
        let lit = hovered(color(tone)).map(linear);
        let expected = color(tone).map(|channel| linear(channel) + (1.0 - linear(channel)) * 0.5);
        for (lit, expected) in lit.into_iter().zip(expected) {
            assert!(
                (lit - expected).abs() < 1e-4,
                "{tone:?}: {lit} against {expected}"
            );
        }
    }
}
