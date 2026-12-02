use matrix_render::appearance::Theme;
use matrix_render::palette::{backdrop, color, ink, lettering};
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
        let ratio = contrast(ink(theme), backdrop(theme));
        assert!(ratio >= 4.5, "{theme:?}: {ratio:.2}");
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
