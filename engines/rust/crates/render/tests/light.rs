use matrix_render::light::{Finish, shade};
use matrix_render::palette::color;
use matrix_view::Tone;

const TONES: [Tone; 5] = [
    Tone::Value,
    Tone::Exempt,
    Tone::Deferred,
    Tone::Allowed,
    Tone::Pending,
];

/// The faces measured: right, top, front and left.
const FACES: [[f32; 3]; 4] = [
    [1.0, 0.0, 0.0],
    [0.0, 1.0, 0.0],
    [0.0, 0.0, 1.0],
    [-1.0, 0.0, 0.0],
];

/// The direction towards the camera when it starts, as `camera::FROM`.
fn starting_eye() -> [f32; 3] {
    unit([1.2, 1.0, 1.6])
}

fn unit([x, y, z]: [f32; 3]) -> [f32; 3] {
    let length = (x * x + y * y + z * z).sqrt();
    [x / length, y / length, z / length]
}

/// Where the TypeScript engine's headlight comes from for a camera in the
/// direction `eye`: from above the camera, between its up and its back.
/// Three.js turns a camera looking straight down so that its up is -z.
fn headlight(eye: [f32; 3]) -> [f32; 3] {
    let [x, y, z] = eye;
    let level = [-x * y, 1.0 - y * y, -z * y];
    let up = if level.iter().map(|c| c * c).sum::<f32>() < 1e-8 {
        [0.0, 0.0, -1.0]
    } else {
        unit(level)
    };
    unit([up[0] + x, up[1] + y, up[2] + z])
}

fn bytes(color: [f32; 3]) -> [u8; 3] {
    color.map(|channel| (channel * 255.0).round() as u8)
}

/// Whether each channel of `got` is within one step of `expected`.
fn near(got: [u8; 3], expected: [u8; 3]) -> bool {
    got.iter().zip(expected).all(|(&a, b)| a.abs_diff(b) <= 1)
}

/// Checks that each tone's face of `faces`, seen from `eye_of(face)`,
/// shows the bytes the TypeScript engine draws, by tone and then by face.
fn check<const N: usize>(
    finish: Finish,
    faces: [[f32; 3]; N],
    eye_of: impl Fn([f32; 3]) -> [f32; 3],
    expected: &[[[u8; 3]; N]; 5],
) {
    let mut wrong = Vec::new();
    for (tone, bytes_of_faces) in TONES.into_iter().zip(expected) {
        for (face, &expected) in faces.into_iter().zip(bytes_of_faces) {
            let eye = eye_of(face);
            let got = bytes(shade(color(tone), finish, face, eye, headlight(eye)));
            if !near(got, expected) {
                wrong.push(format!("{tone:?} {face:?}: {got:?}, not {expected:?}"));
            }
        }
    }
    assert!(wrong.is_empty(), "{wrong:#?}");
}

// The bytes Three.js draws at the middle of a face of the TypeScript
// engine's block in its scene, read in Chromium (ego lite) with #196.

#[test]
fn a_glossy_face_seen_straight_on_shows_what_the_typescript_engine_draws() {
    check(
        Finish::Glossy,
        FACES,
        |face| face,
        &[
            [
                [56, 133, 166],
                [75, 149, 187],
                [87, 156, 185],
                [39, 124, 178],
            ],
            [[0, 112, 70], [0, 128, 93], [14, 136, 94], [0, 103, 78]],
            [
                [178, 117, 16],
                [186, 133, 36],
                [197, 141, 44],
                [153, 107, 11],
            ],
            [
                [116, 120, 125],
                [127, 136, 149],
                [140, 144, 148],
                [95, 111, 136],
            ],
            [
                [157, 81, 115],
                [167, 97, 140],
                [180, 105, 139],
                [132, 72, 126],
            ],
        ],
    );
}

#[test]
fn a_glossy_face_seen_from_the_starting_camera_shows_what_the_typescript_engine_draws() {
    // The left face is turned from this camera.
    let [right, top, front, _] = FACES;
    check(
        Finish::Glossy,
        [right, top, front],
        |_| starting_eye(),
        &[
            [[33, 109, 139], [189, 218, 239], [50, 130, 162]],
            [[0, 88, 52], [175, 213, 228], [0, 108, 66]],
            [[154, 93, 5], [215, 213, 224], [176, 113, 7]],
            [[94, 97, 99], [198, 214, 234], [114, 117, 120]],
            [[133, 61, 90], [209, 206, 233], [156, 76, 110]],
        ],
    );
}

#[test]
fn a_matte_face_seen_straight_on_shows_what_the_typescript_engine_draws() {
    check(
        Finish::Matte,
        FACES,
        |face| face,
        &[
            [
                [57, 141, 173],
                [66, 150, 190],
                [74, 155, 186],
                [42, 132, 186],
            ],
            [[0, 118, 73], [0, 127, 88], [0, 132, 85], [0, 109, 82]],
            [[186, 124, 4], [189, 133, 7], [200, 138, 12], [162, 114, 0]],
            [
                [123, 127, 132],
                [127, 136, 151],
                [137, 142, 146],
                [101, 118, 144],
            ],
            [
                [166, 84, 122],
                [170, 92, 141],
                [181, 98, 136],
                [141, 76, 134],
            ],
        ],
    );
}
