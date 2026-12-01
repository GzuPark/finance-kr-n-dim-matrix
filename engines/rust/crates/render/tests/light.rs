use matrix_render::light::LIGHT;

/// The faces the fixed camera sees: the top, the right and the front.
const SEEN: [([f32; 3], &str); 3] = [
    ([0.0, 1.0, 0.0], "top"),
    ([1.0, 0.0, 0.0], "right"),
    ([0.0, 0.0, 1.0], "front"),
];

#[test]
fn the_three_faces_the_camera_sees_each_have_their_own_shade() {
    for (i, (a, a_name)) in SEEN.into_iter().enumerate() {
        for (b, b_name) in SEEN.into_iter().skip(i + 1) {
            let apart = (LIGHT.shade(a) - LIGHT.shade(b)).abs();
            assert!(apart >= 0.1, "{a_name} and {b_name} are {apart:.3} apart");
        }
    }
}

#[test]
fn a_face_turned_away_from_the_light_keeps_the_ambient_shade() {
    assert_eq!(LIGHT.shade([0.0, -1.0, 0.0]), LIGHT.ambient);
}

#[test]
fn the_light_comes_from_a_unit_direction() {
    let [x, y, z] = LIGHT.toward;

    assert!((x * x + y * y + z * z - 1.0).abs() < 1e-5);
}
