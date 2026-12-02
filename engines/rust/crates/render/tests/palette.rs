use matrix_render::appearance::Theme;
use matrix_render::light::LIGHT;
use matrix_render::palette::{Ink, backdrop, color, ink, lettering};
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

/// The faces of a block the viewer can look straight at: one along each
/// way of each axis.
const FACES: [[f32; 3]; 6] = [
    [1.0, 0.0, 0.0],
    [-1.0, 0.0, 0.0],
    [0.0, 1.0, 0.0],
    [0.0, -1.0, 0.0],
    [0.0, 0.0, 1.0],
    [0.0, 0.0, -1.0],
];

/// The unit directions the camera may look at `face` from: head on, and
/// tilted by up to 80 degrees towards each of the four sides of the face.
fn eyes_on(face: [f32; 3]) -> Vec<[f32; 3]> {
    let sides: Vec<[f32; 3]> = FACES
        .into_iter()
        .filter(|side| side.iter().zip(face).all(|(a, b)| a * b == 0.0))
        .collect();
    let mut eyes = vec![face];
    for side in sides {
        for degrees in [20.0_f32, 40.0, 60.0, 80.0] {
            let (sin, cos) = degrees.to_radians().sin_cos();
            let [a, b, c] = face;
            let [x, y, z] = side;
            eyes.push([a * cos + x * sin, b * cos + y * sin, c * cos + z * sin]);
        }
    }
    eyes
}

#[test]
fn the_text_on_every_face_of_every_block_reads_from_every_angle() {
    for tone in tones() {
        for face in FACES {
            for eye in eyes_on(face) {
                let lit = LIGHT.lit(color(tone), face, eye);
                let ratio = contrast(Ink::On(color(tone)).seen(&LIGHT, face, eye, None), lit);
                assert!(
                    ratio >= 4.5,
                    "{tone:?} facing {face:?} seen from {eye:?}: {ratio:.2}"
                );
            }
        }
    }
}

#[test]
fn the_text_on_an_empty_cell_keeps_its_ink_from_every_angle() {
    let theme = ink(Theme::Dark);
    for face in FACES {
        for eye in eyes_on(face) {
            assert_eq!(Ink::Fixed(theme).seen(&LIGHT, face, eye, None), theme);
        }
    }
}

/// A grey whose relative luminance is `luminance`.
fn grey(luminance: f32) -> [f32; 3] {
    let channel = if luminance <= 0.003_130_8 {
        luminance * 12.92
    } else {
        1.055 * luminance.powf(1.0 / 2.4) - 0.055
    };
    [channel; 3]
}

const WHITE: [f32; 3] = [1.0; 3];
const BLACK: [f32; 3] = [0.0; 3];

#[test]
fn text_keeps_its_ink_while_it_still_reads() {
    // White reads at 4.55 to 1 here and black at 4.62, so black is
    // better, but white is kept.
    let behind = grey(0.181);
    assert!(contrast(WHITE, behind) >= 4.5);
    assert_eq!(lettering(behind, None), BLACK);

    assert_eq!(lettering(behind, Some(WHITE)), WHITE);
}

#[test]
fn text_changes_its_ink_once_it_no_longer_reads() {
    let behind = grey(0.25);
    assert!(contrast(WHITE, behind) < 4.5);

    assert_eq!(lettering(behind, Some(WHITE)), BLACK);
}
