/// The light on the blocks: a light fixed in the world, one that comes
/// from the camera and an ambient floor. It works on linear light, so a
/// face in shade keeps its colour instead of turning muddy. The fragment shader in `gl.rs` lights with the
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
};

impl Light {
    /// The sRGB colour a face of sRGB `color` with the unit `normal` shows
    /// to a camera in the unit direction `eye`, never brighter than `color`.
    pub fn lit(&self, color: [f32; 3], normal: [f32; 3], eye: [f32; 3]) -> [f32; 3] {
        let fixed = dot(self.toward, normal).max(0.0);
        let head = dot(eye, normal).max(0.0);
        // A face that both lights reach would get more than all of its
        // colour, and its brightest channel would clip and shift its hue.
        let diffuse = (self.ambient + self.key * fixed + self.head * head).min(1.0);
        color.map(|channel| srgb(linear(channel) * diffuse))
    }
}

fn dot(a: [f32; 3], b: [f32; 3]) -> f32 {
    a.iter().zip(b).map(|(a, b)| a * b).sum()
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
