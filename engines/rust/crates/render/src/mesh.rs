/// Triangles with a normal at each vertex. `indices` count three per
/// triangle, counter-clockwise seen from outside.
#[derive(Debug, Clone, PartialEq)]
pub struct Mesh {
    pub positions: Vec<[f32; 3]>,
    pub normals: Vec<[f32; 3]>,
    pub indices: Vec<u32>,
}

/// The side of a block, in cells.
pub const BLOCK: f32 = 0.8;

/// How much a block's edges and corners are rounded, in cells.
pub const BLOCK_ROUNDING: f32 = 0.07;

/// A block, rounded as the TypeScript engine's
/// `RoundedBoxGeometry(0.8, 0.8, 0.8, 3, 0.07)`.
pub fn block() -> Mesh {
    rounded_box(BLOCK, BLOCK_ROUNDING, 3)
}

/// A cube of side `size` centred on the origin, its edges and corners
/// rounded with `radius`. Each rounded edge turns through `2 × segments`
/// steps.
///
/// Each face is a grid whose lines near an edge are `radius / segments`
/// apart; a grid point pushed onto the rounded surface becomes a vertex.
/// So the tangents of the steps around a rounded edge are even, as in
/// Three.js's `RoundedBoxGeometry`.
pub fn rounded_box(size: f32, radius: f32, segments: u16) -> Mesh {
    let flat = size / 2.0 - radius;
    let steps: Vec<f32> = (0..=segments)
        .map(|k| radius * f32::from(k) / f32::from(segments))
        .collect();
    let lines: Vec<f32> = steps
        .iter()
        .rev()
        .map(|step| -flat - step)
        .chain(steps.iter().map(|step| flat + step))
        .collect();
    let across = 2 * (u32::from(segments) + 1);

    let mut mesh = Mesh {
        positions: Vec::new(),
        normals: Vec::new(),
        indices: Vec::new(),
    };
    let mut base = 0;
    // Each face: the axis it faces along and the axis of its rows. The
    // third axis is the columns, so that rows × columns is the facing axis
    // and the grid winds counter-clockwise seen from +axis.
    for (axis, u) in [(0, 1), (1, 2), (2, 0)] {
        for side in [1.0_f32, -1.0] {
            for &along_u in &lines {
                for &along_v in &lines {
                    let point = [0, 1, 2].map(|i| match i {
                        _ if i == axis => side * size / 2.0,
                        _ if i == u => along_u,
                        _ => along_v,
                    });
                    let core = point.map(|c| c.clamp(-flat, flat));
                    let normal = unit([0, 1, 2].map(|i| at(point, i) - at(core, i)));
                    mesh.positions
                        .push([0, 1, 2].map(|i| at(core, i) + radius * at(normal, i)));
                    mesh.normals.push(normal);
                }
            }
            for i in 0..across - 1 {
                for j in 0..across - 1 {
                    let corner = |di: u32, dj: u32| base + (i + di) * across + j + dj;
                    let quad = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
                    let [a, b, c, d] = if side > 0.0 {
                        quad
                    } else {
                        let [a, b, c, d] = quad;
                        [a, d, c, b]
                    };
                    mesh.indices.extend([a, b, c, a, c, d]);
                }
            }
            base += across * across;
        }
    }
    mesh
}

fn at(vector: [f32; 3], index: usize) -> f32 {
    vector.get(index).copied().unwrap_or(0.0)
}

fn unit(vector: [f32; 3]) -> [f32; 3] {
    let length = vector.iter().map(|c| c * c).sum::<f32>().sqrt();
    vector.map(|c| c / length)
}
