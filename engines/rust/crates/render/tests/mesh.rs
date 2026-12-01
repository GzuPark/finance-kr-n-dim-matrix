use matrix_render::mesh::{Mesh, rounded_box};

const SIZE: f32 = 0.8;
const RADIUS: f32 = 0.1;

fn mesh() -> Mesh {
    rounded_box(SIZE, RADIUS, 4)
}

fn sub(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn dot(a: [f32; 3], b: [f32; 3]) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn cross(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn length(a: [f32; 3]) -> f32 {
    dot(a, a).sqrt()
}

#[test]
fn the_box_spans_its_size_on_every_axis() {
    let mesh = mesh();
    for axis in 0..3 {
        let along = mesh.positions.iter().map(|p| p[axis]);
        let low = along.clone().fold(f32::INFINITY, f32::min);
        let high = along.fold(f32::NEG_INFINITY, f32::max);
        assert!((low + SIZE / 2.0).abs() < 1e-6, "axis {axis} low {low}");
        assert!((high - SIZE / 2.0).abs() < 1e-6, "axis {axis} high {high}");
    }
}

#[test]
fn every_vertex_lies_on_the_rounded_surface_with_its_normal_pointing_out() {
    let mesh = mesh();
    let flat = SIZE / 2.0 - RADIUS;
    assert_eq!(mesh.positions.len(), mesh.normals.len());
    for (position, normal) in mesh.positions.iter().zip(&mesh.normals) {
        let core = position.map(|c| c.clamp(-flat, flat));
        let out = sub(*position, core);
        assert!((length(out) - RADIUS).abs() < 1e-5, "{position:?}");
        assert!((length(*normal) - 1.0).abs() < 1e-5, "{normal:?}");
        let along = out.map(|c| c / RADIUS);
        assert!(
            length(sub(along, *normal)) < 1e-5,
            "{position:?} {normal:?}"
        );
    }
}

#[test]
fn every_triangle_faces_outward() {
    let mesh = mesh();
    assert_eq!(mesh.indices.len() % 3, 0);
    for triangle in mesh.indices.chunks(3) {
        let [a, b, c] = [0, 1, 2].map(|i| mesh.positions[usize::try_from(triangle[i]).unwrap()]);
        let face = cross(sub(b, a), sub(c, a));
        let middle = [0, 1, 2].map(|axis| (a[axis] + b[axis] + c[axis]) / 3.0);
        assert!(dot(face, middle) > 0.0, "{triangle:?}");
    }
}
