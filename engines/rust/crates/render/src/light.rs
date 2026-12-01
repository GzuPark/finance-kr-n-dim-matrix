/// A directional light with an ambient floor. The fragment shader in
/// `gl.rs` shades with the same formula as `shade`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Light {
    /// The unit direction towards the light.
    pub toward: [f32; 3],
    /// How bright a face turned away from the light still is, in `0..=1`.
    pub ambient: f32,
}

/// The light comes from above, right and a little in front, so the top,
/// the right and the front of a block each have their own shade from the
/// camera.
pub const LIGHT: Light = Light {
    // [0.5, 0.8, 0.3], made unit.
    toward: [0.505_076, 0.808_122, 0.303_046],
    ambient: 0.45,
};

impl Light {
    /// How bright a face with the unit `normal` is, in `0..=1`.
    pub fn shade(&self, normal: [f32; 3]) -> f32 {
        let facing: f32 = self.toward.iter().zip(normal).map(|(a, b)| a * b).sum();
        self.ambient + (1.0 - self.ambient) * facing.max(0.0)
    }
}
