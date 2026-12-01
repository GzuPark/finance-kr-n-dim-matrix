use crate::instances::Block;

/// Half the vertical field of view, in radians.
const HALF_FOV: f32 = std::f32::consts::PI / 8.0;

/// Where the camera looks from, before scaling to the cube: right of,
/// above and in front of the middle.
const FROM: [f32; 3] = [1.2, 1.0, 1.6];

/// The view and projection of a camera that looks at the middle of the
/// cube from a fixed direction, far enough to see every cell of `blocks`
/// on a canvas of `aspect` (width over height). Column-major, as WebGL
/// takes it. A canvas with no width or height shows nothing; its aspect is
/// taken as 1 so the matrix stays finite.
pub fn fixed(aspect: f32, blocks: &[Block]) -> [f32; 16] {
    let aspect = if aspect.is_finite() && aspect > 0.0 {
        aspect
    } else {
        1.0
    };
    // The half-diagonal of a cell, so whole cells fit and not only centres.
    let cell = 3.0_f32.sqrt() / 2.0;
    let radius = blocks
        .iter()
        .map(|block| length(block.at) + cell)
        .fold(cell, f32::max);
    let half_width = (HALF_FOV.tan() * aspect).atan();
    let distance = radius / HALF_FOV.min(half_width).sin();
    let direction = FROM.map(|c| c / length(FROM));
    let eye = direction.map(|c| c * distance);
    let near = distance - radius;
    let far = distance + radius;
    multiply(perspective(aspect, near, far), look_at(eye))
}

fn perspective(aspect: f32, near: f32, far: f32) -> [f32; 16] {
    let f = 1.0 / HALF_FOV.tan();
    [
        f / aspect,
        0.0,
        0.0,
        0.0,
        0.0,
        f,
        0.0,
        0.0,
        0.0,
        0.0,
        (far + near) / (near - far),
        -1.0,
        0.0,
        0.0,
        2.0 * far * near / (near - far),
        0.0,
    ]
}

/// The view from `eye` towards the origin, with +y up.
fn look_at(eye: [f32; 3]) -> [f32; 16] {
    let back = normalize(eye);
    let right = normalize(cross([0.0, 1.0, 0.0], back));
    let up = cross(back, right);
    [
        right[0],
        up[0],
        back[0],
        0.0,
        right[1],
        up[1],
        back[1],
        0.0,
        right[2],
        up[2],
        back[2],
        0.0,
        -dot(right, eye),
        -dot(up, eye),
        -dot(back, eye),
        1.0,
    ]
}

fn multiply(a: [f32; 16], b: [f32; 16]) -> [f32; 16] {
    std::array::from_fn(|i| {
        let (column, row) = (i / 4, i % 4);
        (0..4)
            .map(|k| at(&a, k * 4 + row) * at(&b, column * 4 + k))
            .sum()
    })
}

fn at(values: &[f32], index: usize) -> f32 {
    values.get(index).copied().unwrap_or(0.0)
}

fn dot(a: [f32; 3], b: [f32; 3]) -> f32 {
    a.iter().zip(b).map(|(a, b)| a * b).sum()
}

fn cross(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    let [ax, ay, az] = a;
    let [bx, by, bz] = b;
    [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx]
}

fn length(a: [f32; 3]) -> f32 {
    dot(a, a).sqrt()
}

fn normalize(a: [f32; 3]) -> [f32; 3] {
    a.map(|c| c / length(a))
}
