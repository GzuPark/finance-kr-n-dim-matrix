use matrix_view::CubeModel;

/// What the engine needs from whatever draws the cube. The engine calls it,
/// so the engine defines it; `matrix-render` implements it. RUST_ENGINE.md
/// "포트와 DI".
pub trait Scene {
    /// Makes the picture match `input`. The same input twice gives the same
    /// picture.
    fn apply(&mut self, input: SceneInput<'_>);
    /// Puts the camera back where it starts. A command, not part of the
    /// picture, so it is not in `SceneInput`.
    fn reset_camera(&mut self);
}

/// The whole picture, handed over on every change.
#[derive(Debug, Clone, Copy)]
pub struct SceneInput<'a> {
    pub model: &'a CubeModel,
    /// Whether the cube turns by itself.
    pub auto_rotate: bool,
    /// Whether a drag leaves the head-on view faced.
    pub front_locked: bool,
}
