use matrix_render::light::LIGHT;
use matrix_render::palette::color;
use matrix_view::Tone;

/// The direction towards the camera when it starts, as `camera::FROM`.
fn starting_eye() -> [f32; 3] {
    unit([1.2, 1.0, 1.6])
}

fn unit([x, y, z]: [f32; 3]) -> [f32; 3] {
    let length = (x * x + y * y + z * z).sqrt();
    [x / length, y / length, z / length]
}

fn linear(channel: f32) -> f32 {
    if channel <= 0.04045 {
        channel / 12.92
    } else {
        ((channel + 0.055) / 1.055).powf(2.4)
    }
}

fn srgb(channel: f32) -> f32 {
    if channel <= 0.003_130_8 {
        channel * 12.92
    } else {
        1.055 * channel.powf(1.0 / 2.4) - 0.055
    }
}

const GREY: [f32; 3] = [0.6, 0.6, 0.6];

/// The faces the starting camera sees: the top, the right and the front.
const SEEN: [([f32; 3], &str); 3] = [
    ([0.0, 1.0, 0.0], "top"),
    ([1.0, 0.0, 0.0], "right"),
    ([0.0, 0.0, 1.0], "front"),
];

#[test]
fn the_three_faces_the_starting_camera_sees_each_have_their_own_shade() {
    let eye = starting_eye();
    for (i, (a, a_name)) in SEEN.into_iter().enumerate() {
        for (b, b_name) in SEEN.into_iter().skip(i + 1) {
            let apart = (LIGHT.lit(GREY, a, eye)[0] - LIGHT.lit(GREY, b, eye)[0]).abs();
            assert!(apart >= 0.05, "{a_name} and {b_name} are {apart:.3} apart");
        }
    }
}

#[test]
fn a_face_the_camera_looks_at_is_lit_with_the_fixed_light_behind_it() {
    let left = [-1.0, 0.0, 0.0];

    let [seen, ..] = LIGHT.lit(GREY, left, left);
    let [unseen, ..] = LIGHT.lit(GREY, left, [1.0, 0.0, 0.0]);

    assert!(seen - unseen >= 0.15, "{seen:.3} against {unseen:.3}");
}

#[test]
fn a_face_turned_from_every_light_keeps_the_ambient_light_in_linear_light() {
    let below = [0.0, -1.0, 0.0];
    let colour = color(Tone::Value);

    let lit = LIGHT.lit(colour, below, [0.0, 1.0, 0.0]);

    for (lit, colour) in lit.into_iter().zip(colour) {
        let expected = srgb(linear(colour) * LIGHT.ambient);
        assert!((lit - expected).abs() < 1e-4, "{lit} is not {expected}");
    }
}

#[test]
fn a_face_never_shows_brighter_than_its_tone() {
    let faces = [
        [1.0, 0.0, 0.0],
        [-1.0, 0.0, 0.0],
        [0.0, 1.0, 0.0],
        [0.0, -1.0, 0.0],
        [0.0, 0.0, 1.0],
        [0.0, 0.0, -1.0],
    ];
    let tones = [
        Tone::Value,
        Tone::Exempt,
        Tone::Deferred,
        Tone::Allowed,
        Tone::Pending,
    ];
    for tone in tones {
        for face in faces {
            let lit = LIGHT.lit(color(tone), face, face);
            for (lit, colour) in lit.into_iter().zip(color(tone)) {
                assert!(
                    lit <= colour + 1e-4,
                    "{tone:?} facing {face:?}: {lit} over {colour}"
                );
            }
        }
    }
}

#[test]
fn the_light_comes_from_a_unit_direction() {
    let [x, y, z] = LIGHT.toward;

    assert!((x * x + y * y + z * z - 1.0).abs() < 1e-5);
}
