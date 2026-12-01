use matrix_view::Tone;

/// The sRGB colour of a tone, each channel in `0.0..=1.0`. Five of the
/// Okabe-Ito colours, the five that stay furthest apart under protanopia,
/// deuteranopia and tritanopia.
/// RUST_ENGINE.md "렌더러" "색의 값".
pub fn color(tone: Tone) -> [f32; 3] {
    let [r, g, b] = match tone {
        Tone::Value => [0x56, 0xB4, 0xE9],
        Tone::Exempt => [0xF0, 0xE4, 0x42],
        Tone::Deferred => [0xE6, 0x9F, 0x00],
        Tone::Allowed => [0x00, 0x72, 0xB2],
        Tone::Pending => [0xD5, 0x5E, 0x00],
    };
    [r, g, b].map(|channel: u8| f32::from(channel) / 255.0)
}
