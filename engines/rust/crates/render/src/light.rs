//! The light on the blocks, as the TypeScript engine's Three.js scene
//! lights its `MeshPhysicalMaterial` blocks: an ambient light, two fixed
//! lights, a headlight from above the camera and a grey room around them,
//! tone mapped with ACES Filmic. `shade` follows Three.js r187's
//! `lights_physical_pars_fragment` and `tonemapping_pars_fragment` step by
//! step, and the fragment shader in `gl.rs` follows `shade`.
//! RUST_ENGINE.md "블록 그리기".

use std::f32::consts::PI;

/// How a block's surface takes light.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Finish {
    /// A solid block: a little rough, a little metal, under a clear coat.
    Glossy,
    /// A faint block: rough all over, with no reflection.
    Matte,
    /// An axis bar.
    Bar,
    /// The ball where the axis bars meet.
    Joint,
}

impl Finish {
    /// Every finish.
    pub(crate) const ALL: [Finish; 4] = [Finish::Glossy, Finish::Matte, Finish::Bar, Finish::Joint];
}

/// The light of the ambient light, in linear light.
pub(crate) const AMBIENT: f32 = 0.35;

/// The two lights fixed in the world: the direction towards each, its sRGB
/// colour and its intensity.
pub(crate) const FIXED: [([f32; 3], [u8; 3], f32); 2] = [
    ([5.0, 3.0, 6.0], [0xFF, 0xE3, 0xC4], 1.2),
    ([-4.0, 2.0, -5.0], [0x8A, 0xB8, 0xFF], 1.4),
];

/// The intensity of the white headlight.
pub(crate) const HEAD: f32 = 0.9;

/// How much of the room's light reaches the blocks.
pub(crate) const ENVIRONMENT: f32 = 0.12;

/// How bright the light is before it is tone mapped.
pub(crate) const EXPOSURE: f32 = 0.8;

/// The room around the blocks: Three.js's `RoomEnvironment` as its PMREM
/// gives it, on a 128 × 64 grid of directions. Each point is four half
/// floats, the room blurred to PMREM levels 2, 3, 4 and 5. Above 5 every
/// level is the same. The first row looks straight down; a row's first
/// point looks along +x and the points turn towards +z. The room is grey,
/// so one channel is enough. RUST_ENGINE.md "블록 그리기" says how it was
/// made.
pub(crate) const ROOM: &[u8; ROOM_WIDTH * ROOM_HEIGHT * 4 * 2] =
    include_bytes!("light/environment.bin");
pub(crate) const ROOM_WIDTH: usize = 128;
pub(crate) const ROOM_HEIGHT: usize = 64;

/// The level of `ROOM`'s first channel, and of its last.
const SHARPEST: f32 = 2.0;
const BLURRIEST: f32 = 5.0;

/// Three.js's DFG table (`DFGLUTData.js`, MIT): 16 × 16 pairs of half
/// floats, the scale and the bias of the reflectance. Rows step the
/// cosine between the normal and the view, columns the roughness.
const DFG: &[u8; 16 * 16 * 2 * 2] = include_bytes!("light/dfg.bin");

/// How much each of `ROOM`'s four levels counts for a surface of
/// `roughness`, as Three.js's `roughnessToMip` with five levels picks a
/// level and mixes the two around it.
pub(crate) fn levels(roughness: f32) -> [f32; 4] {
    let r = roughness.clamp(0.0, 1.0);
    let level = (BLURRIEST * r * (2.0 - r)).clamp(SHARPEST, BLURRIEST);
    let low = level.floor().min(BLURRIEST - 1.0);
    let t = level - low;
    std::array::from_fn(|i| {
        let at = SHARPEST + i as f32;
        if at == low {
            1.0 - t
        } else if at == low + 1.0 {
            t
        } else {
            0.0
        }
    })
}

/// The column of `DFG` at `roughness`, read as WebGL reads the table:
/// linearly between the middles of its texels, held at the ends.
pub(crate) fn curve(roughness: f32) -> [[f32; 2]; 16] {
    let (x0, x1, t) = between(roughness);
    std::array::from_fn(|row| {
        let at = |column: usize| {
            [0, 1].map(|k| {
                let i = ((row * 16 + column) * 2 + k) * 2;
                match DFG.get(i..i + 2) {
                    Some(&[low, high]) => half(u16::from_le_bytes([low, high])),
                    _ => 0.0,
                }
            })
        };
        let [a, b] = [at(x0), at(x1)];
        [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    })
}

/// The two texels of a 16-texel row that WebGL mixes at `u`, and how much
/// of the second.
fn between(u: f32) -> (usize, usize, f32) {
    let x = u * 16.0 - 0.5;
    let low = x.floor().clamp(0.0, 14.0);
    (low as usize, low as usize + 1, (x - low).clamp(0.0, 1.0))
}

/// What a finish is made of, as Three.js derives it from the material.
pub(crate) struct Surface {
    pub roughness: f32,
    pub metalness: f32,
    /// The reflectance of the part that is not metal, head on and grazing.
    pub f0: f32,
    pub f90: f32,
    pub clearcoat: f32,
    pub clearcoat_roughness: f32,
}

impl Finish {
    pub(crate) fn surface(self) -> Surface {
        match self {
            // MeshPhysicalMaterial({ roughness: 0.38, metalness: 0.1,
            // clearcoat: 0.5, clearcoatRoughness: 0.35 }), ior 1.5.
            Finish::Glossy => Surface {
                roughness: 0.38,
                metalness: 0.1,
                f0: 0.04,
                f90: 1.0,
                clearcoat: 0.5,
                clearcoat_roughness: 0.35,
            },
            // MeshPhysicalMaterial({ roughness: 1, metalness: 0,
            // clearcoat: 0, specularIntensity: 0 }).
            Finish::Matte => Surface {
                roughness: 1.0,
                metalness: 0.0,
                f0: 0.0,
                f90: 0.0,
                clearcoat: 0.0,
                clearcoat_roughness: 0.0,
            },
            // MeshStandardMaterial({ roughness: 0.4, metalness: 0.05 }).
            Finish::Bar => Surface {
                roughness: 0.4,
                metalness: 0.05,
                f0: 0.04,
                f90: 1.0,
                clearcoat: 0.0,
                clearcoat_roughness: 0.0,
            },
            // MeshStandardMaterial({ roughness: 0.3, metalness: 0.05 }).
            Finish::Joint => Surface {
                roughness: 0.3,
                metalness: 0.05,
                f0: 0.04,
                f90: 1.0,
                clearcoat: 0.0,
                clearcoat_roughness: 0.0,
            },
        }
    }
}

/// The colour and intensity of the ambient light and the fixed lights in
/// linear light, with the unit direction towards each fixed light.
pub(crate) fn fixed_lights() -> [([f32; 3], [f32; 3]); 2] {
    FIXED.map(|(toward, srgb, intensity)| {
        let color = srgb.map(|c| linear(f32::from(c) / 255.0) * intensity);
        (unit(toward), color)
    })
}

/// What one light does at a point of a face: its colour, how square it
/// falls on the face, the cosine between the view and the half vector, and
/// how much of it the base and the clear coat reflect towards the camera.
struct Ray {
    color: [f32; 3],
    nl: f32,
    vh: f32,
    lobe: f32,
    coat: f32,
}

/// The sRGB colour, each channel 0 to 1, that a face of sRGB `color` with
/// the unit `normal` shows to a camera in the unit direction `view`, with
/// the headlight in the unit direction `head`.
pub fn shade(
    color: [f32; 3],
    finish: Finish,
    normal: [f32; 3],
    view: [f32; 3],
    head: [f32; 3],
) -> [f32; 3] {
    let s = finish.surface();
    let nv = dot(normal, view).max(0.0);
    let dfg = dfg(&curve(s.roughness), nv);
    let [key, rim] = fixed_lights();
    let rays = [key, rim, (head, [HEAD; 3])].map(|(toward, color)| {
        let nl = dot(normal, toward).max(0.0);
        let half = unit(add(toward, view));
        let nh = dot(normal, half).max(0.0);
        let vh = dot(view, half).max(0.0);
        let lobe = |roughness: f32| {
            let a = roughness.max(0.045).powi(2);
            visibility(a, nl, nv) * distribution(a, nh)
        };
        Ray {
            color,
            nl,
            vh,
            lobe: lobe(s.roughness),
            coat: schlick(0.04, 1.0, vh) * lobe(s.clearcoat_roughness),
        }
    });
    let around = PI * room(levels(1.0), normal) * ENVIRONMENT;
    let radiance = room(levels(s.roughness), reflected(normal, view, s.roughness)) * ENVIRONMENT;
    let coat_dfg = self::dfg(&curve(s.clearcoat_roughness), nv);
    let coat_radiance = room(
        levels(s.clearcoat_roughness),
        reflected(normal, view, s.clearcoat_roughness),
    ) * ENVIRONMENT
        * (0.04 * coat_dfg[0] + coat_dfg[1]);
    let coat_fresnel = schlick(0.04, 1.0, nv);
    let (single, multiple) = scattering(dfg, s.f0, s.f90);

    let channel = |albedo: f32, colors: [f32; 3]| {
        let diffuse = albedo * (1.0 - s.metalness);
        let specular = s.f0 * (1.0 - s.metalness) + albedo * s.metalness;
        let compensation = 1.0 + specular * (1.0 / (dfg[0] + dfg[1]) - 1.0);
        let mut out = 0.0;
        let mut coat = 0.0;
        for (ray, color) in rays.iter().zip(colors) {
            let irradiance = color * ray.nl;
            let reflected = schlick(specular, s.f90, ray.vh) * ray.lobe * compensation;
            let scattered = diffuse / PI * (1.0 - schlick(s.f0, s.f90, ray.vh));
            out += irradiance * (reflected + scattered);
            coat += irradiance * ray.coat;
        }
        let (metal_single, metal_multiple) = scattering(dfg, albedo, s.f90);
        let total_single = single * (1.0 - s.metalness) + metal_single * s.metalness;
        let total_multiple = multiple * (1.0 - s.metalness) + metal_multiple * s.metalness;
        let unreflected = diffuse / PI * (1.0 - single - multiple);
        out += (AMBIENT + around) * unreflected
            + radiance * total_single
            + total_multiple * around / PI;
        out * (1.0 - s.clearcoat * coat_fresnel) + (coat + coat_radiance) * s.clearcoat
    };
    let [r, g, b] = color.map(linear);
    let [[kr, kg, kb], [rr, rg, rb], [hr, hg, hb]] = rays.each_ref().map(|ray| ray.color);
    aces([
        channel(r, [kr, rr, hr]),
        channel(g, [kg, rg, hg]),
        channel(b, [kb, rb, hb]),
    ])
    .map(srgb)
}

/// Three.js's `F_Schlick`.
fn schlick(f0: f32, f90: f32, vh: f32) -> f32 {
    let fresnel = ((-5.554_73 * vh - 6.983_16) * vh).exp2();
    f0 * (1.0 - fresnel) + f90 * fresnel
}

/// Three.js's `V_GGX_SmithCorrelated`.
fn visibility(alpha: f32, nl: f32, nv: f32) -> f32 {
    let a2 = alpha * alpha;
    let gv = nl * (a2 + (1.0 - a2) * nv * nv).sqrt();
    let gl = nv * (a2 + (1.0 - a2) * nl * nl).sqrt();
    0.5 / (gv + gl).max(1e-6)
}

/// Three.js's `D_GGX`.
fn distribution(alpha: f32, nh: f32) -> f32 {
    let a2 = alpha * alpha;
    let d = nh * nh * (a2 - 1.0) + 1.0;
    a2 / (PI * d * d)
}

/// Three.js's `computeMultiscattering`: the light reflected once and the
/// light reflected more than once, for a reflectance of `f0` and `f90`.
fn scattering(dfg: [f32; 2], f0: f32, f90: f32) -> (f32, f32) {
    let single = f0 * dfg[0] + f90 * dfg[1];
    let missed = 1.0 - dfg[0] - dfg[1];
    let average = f0 + (1.0 - f0) * 0.047_619;
    let multiple = single * average / (1.0 - missed * average);
    (single, multiple * missed)
}

/// A `curve` of `DFG` at the cosine `nv`, read as WebGL reads the table.
fn dfg(curve: &[[f32; 2]; 16], nv: f32) -> [f32; 2] {
    let (y0, y1, t) = between(nv);
    let (Some(a), Some(b)) = (curve.get(y0), curve.get(y1)) else {
        return [0.0; 2];
    };
    [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}

/// The direction a surface of `roughness` reflects the room from, as
/// Three.js's `getIBLRadiance` bends it towards the normal.
fn reflected(normal: [f32; 3], view: [f32; 3], roughness: f32) -> [f32; 3] {
    let mirror = sub(scale(normal, 2.0 * dot(normal, view)), view);
    let bend = roughness.powi(4);
    unit(add(scale(mirror, 1.0 - bend), scale(normal, bend)))
}

/// The light of the room from the direction `along`, mixed from `ROOM`'s
/// levels by `levels`, read as WebGL reads a texture that repeats
/// across and is held at the top and the bottom.
fn room(levels: [f32; 4], along: [f32; 3]) -> f32 {
    let along = unit(along);
    let polar = along[1].clamp(-1.0, 1.0).acos();
    let turn = along[2].atan2(along[0]).rem_euclid(2.0 * PI);
    let u = turn / (2.0 * PI) * ROOM_WIDTH as f32 - 0.5;
    let v = (1.0 - polar / PI) * ROOM_HEIGHT as f32 - 0.5;
    let x = u.floor();
    let tx = u - x;
    let y = v.floor().clamp(0.0, (ROOM_HEIGHT - 2) as f32);
    let ty = (v - y).clamp(0.0, 1.0);
    let column = |x: f32| (x as i64).rem_euclid(ROOM_WIDTH as i64) as usize;
    let (x0, x1, y0) = (column(x), column(x + 1.0), y as usize);
    let at = |x: usize, y: usize| {
        let texel = (0..4).map(|channel| {
            let i = ((y * ROOM_WIDTH + x) * 4 + channel) * 2;
            match ROOM.get(i..i + 2) {
                Some(&[low, high]) => half(u16::from_le_bytes([low, high])),
                _ => 0.0,
            }
        });
        texel
            .zip(levels)
            .map(|(value, weight)| value * weight)
            .sum::<f32>()
    };
    let row = |y: usize| at(x0, y) * (1.0 - tx) + at(x1, y) * tx;
    row(y0) * (1.0 - ty) + row(y0 + 1) * ty
}

/// The value of a positive IEEE half float.
fn half(bits: u16) -> f32 {
    let exponent = i32::from((bits >> 10) & 0x1F);
    let fraction = f32::from(bits & 0x3FF);
    match exponent {
        0 => fraction * 2f32.powi(-24),
        _ => (1.0 + fraction / 1024.0) * 2f32.powi(exponent - 15),
    }
}

/// Three.js's `ACESFilmicToneMapping` at `EXPOSURE`.
fn aces(color: [f32; 3]) -> [f32; 3] {
    const INPUT: [[f32; 3]; 3] = [
        [0.597_19, 0.354_58, 0.048_23],
        [0.076_00, 0.908_34, 0.015_66],
        [0.028_40, 0.133_83, 0.837_77],
    ];
    const OUTPUT: [[f32; 3]; 3] = [
        [1.604_75, -0.531_08, -0.073_67],
        [-0.102_08, 1.108_13, -0.006_05],
        [-0.003_27, -0.072_76, 1.076_02],
    ];
    let color = INPUT.map(|row| dot(row, scale(color, EXPOSURE / 0.6)));
    let fitted = color.map(|v| {
        let a = v * (v + 0.024_578_6) - 0.000_090_537;
        let b = v * (0.983_729 * v + 0.432_951) + 0.238_081;
        a / b
    });
    OUTPUT.map(|row| dot(row, fitted).clamp(0.0, 1.0))
}

fn dot(a: [f32; 3], b: [f32; 3]) -> f32 {
    a.iter().zip(b).map(|(a, b)| a * b).sum()
}

fn add(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

fn sub(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn scale(a: [f32; 3], by: f32) -> [f32; 3] {
    a.map(|c| c * by)
}

fn unit(a: [f32; 3]) -> [f32; 3] {
    scale(a, 1.0 / dot(a, a).sqrt())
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
