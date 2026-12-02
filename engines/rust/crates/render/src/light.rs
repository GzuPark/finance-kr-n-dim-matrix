/// The light on the blocks: a light fixed in the world, one that comes
/// from the camera, an ambient floor and a glossy highlight of the fixed
/// light. It works on linear light, so a face in shade keeps its colour
/// instead of turning muddy. The fragment shader in `gl.rs` lights with the
/// same formula as `lit`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Light {
    /// The unit direction towards the light fixed in the world.
    pub toward: [f32; 3],
    /// How much of the colour the fixed light adds to a face facing it.
    pub key: f32,
    /// How much of the colour the light from the camera adds to a face
    /// facing the camera.
    pub head: f32,
    /// How much of the colour a face turned from every light keeps.
    pub ambient: f32,
    /// How much white the highlight adds at its brightest.
    pub shine: f32,
    /// How tight the highlight is: the larger, the smaller the spot.
    pub gloss: f32,
}

/// The fixed light comes from above and a little in front, so from the
/// starting camera the top of a block is the brightest, its front next and
/// its right the darkest, as in the TypeScript engine. The light from the
/// camera lights whatever face the camera turns to, as that engine's
/// headlight does.
pub const LIGHT: Light = Light {
    // [0.0, 0.9, 0.2], made unit.
    toward: [0.0, 0.976_187, 0.216_930],
    key: 0.5,
    head: 0.4,
    ambient: 0.2,
    shine: 0.3,
    gloss: 24.0,
};

impl Light {
    /// The sRGB colour a face of sRGB `color` with the unit `normal` shows
    /// to a camera in the unit direction `eye`, each channel in `0..=1`.
    pub fn lit(&self, color: [f32; 3], normal: [f32; 3], eye: [f32; 3]) -> [f32; 3] {
        let fixed = dot(self.toward, normal).max(0.0);
        let head = dot(eye, normal).max(0.0);
        let diffuse = self.ambient + self.key * fixed + self.head * head;
        // A face the camera or the light cannot see gets no highlight, which
        // also keeps `half` away from the zero vector.
        let highlight = if fixed > 0.0 && head > 0.0 {
            let [x, y, z] = self.toward;
            let [a, b, c] = eye;
            let half = unit([x + a, y + b, z + c]);
            self.shine * dot(half, normal).max(0.0).powf(self.gloss)
        } else {
            0.0
        };
        color.map(|channel| srgb((linear(channel) * diffuse + highlight).min(1.0)))
    }
}

fn dot(a: [f32; 3], b: [f32; 3]) -> f32 {
    a.iter().zip(b).map(|(a, b)| a * b).sum()
}

fn unit(v: [f32; 3]) -> [f32; 3] {
    let length = dot(v, v).sqrt();
    v.map(|c| c / length)
}

/// An sRGB channel in linear light.
fn linear(channel: f32) -> f32 {
    if channel <= 0.040_45 {
        channel / 12.92
    } else {
        ((channel + 0.055) / 1.055).powf(2.4)
    }
}

/// A linear channel in sRGB.
fn srgb(channel: f32) -> f32 {
    if channel <= 0.003_130_8 {
        channel * 12.92
    } else {
        1.055 * channel.powf(1.0 / 2.4) - 0.055
    }
}
