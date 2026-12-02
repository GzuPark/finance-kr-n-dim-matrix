//! Which block a line of sight points at. RUST_ENGINE.md "화면 좌표에서 칸
//! 찾기".

use crate::camera::Ray;

/// The block of `blocks` that `ray` meets first, each block a key, its
/// centre, and whether it is faint, a box `side` wide. `None` when the ray
/// meets none, or meets a faint block first: a faint block cannot be
/// pointed at, nor can a block seen through it.
pub fn first<K>(
    ray: &Ray,
    blocks: impl IntoIterator<Item = (K, [f32; 3], bool)>,
    side: f32,
) -> Option<K> {
    blocks
        .into_iter()
        .filter_map(|(key, at, faint)| Some((entry(ray, at, side / 2.0)?, key, faint)))
        .min_by(|(a, ..), (b, ..)| a.total_cmp(b))
        .and_then(|(_, key, faint)| (!faint).then_some(key))
}

/// How far along `ray` it enters the box `half` from `centre` on every
/// side, by the slab method; `None` when it misses the box or the box is
/// behind it.
fn entry(ray: &Ray, centre: [f32; 3], half: f32) -> Option<f32> {
    let mut near = 0.0_f32;
    let mut far = f32::INFINITY;
    for ((from, along), centre) in ray.from.into_iter().zip(ray.along).zip(centre) {
        let (low, high) = (centre - half - from, centre + half - from);
        if along == 0.0 {
            if low > 0.0 || high < 0.0 {
                return None;
            }
            continue;
        }
        let (a, b) = (low / along, high / along);
        near = near.max(a.min(b));
        far = far.min(a.max(b));
    }
    (near <= far).then_some(near)
}
