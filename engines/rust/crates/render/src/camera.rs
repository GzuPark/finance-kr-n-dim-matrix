use crate::mesh::BLOCK;

/// Half the vertical field of view, in radians: half the TypeScript
/// engine's 50° `FOV`.
const HALF_FOV: f32 = 25.0 * std::f32::consts::PI / 180.0;

/// Where the camera looks from, before scaling to the cube: right of,
/// above and in front of the middle. The TypeScript engine's
/// `START_DIRECTION`.
const FROM: [f32; 3] = [1.0, 1.45, 1.3];

/// How close the camera comes to looking straight down or up, in radians:
/// the TypeScript engine's `OrbitControls` stops as close. Past straight
/// above, the picture would turn over; up to it, the screen's right comes
/// from the azimuth and stays level, as `OrbitControls` keeps it.
const POLAR_MARGIN: f32 = 1e-6;

/// The closest the camera comes, as a share of the radius of what it fits:
/// the TypeScript engine's `limitZoom`. It may come in among the blocks.
const CLOSEST: f32 = 0.5;

/// The farthest the camera goes, as a multiple of the distance it is fitted
/// at from where it looks.
const FARTHEST: f32 = 3.0;

/// The room in front of and behind `bounds`, in cells, before the camera's
/// near and far planes.
const DEPTH_ROOM: f32 = 1.0;

/// How much farther than just fitting the camera stands, so the cube does
/// not touch the canvas's edge: the TypeScript engine's `MARGIN`.
const MARGIN: f32 = 1.05;

/// A box, in cells.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Bounds {
    pub low: [f32; 3],
    pub high: [f32; 3],
}

impl Bounds {
    /// The box that holds the faces a block would have in each of the
    /// cells at `centres`, with a block or without, or `None` without
    /// cells: the TypeScript engine's `cellExtent`.
    pub fn around(centres: &[[f32; 3]]) -> Option<Bounds> {
        let first = *centres.first()?;
        let start = Bounds {
            low: first,
            high: first,
        };
        let centres = start.including(centres);
        Some(Bounds {
            low: centres.low.map(|c| c - BLOCK / 2.0),
            high: centres.high.map(|c| c + BLOCK / 2.0),
        })
    }

    /// The box grown to hold every one of `points` too.
    pub fn including(self, points: &[[f32; 3]]) -> Bounds {
        points.iter().fold(self, |bounds, point| Bounds {
            low: std::array::from_fn(|i| at(&bounds.low, i).min(at(point, i))),
            high: std::array::from_fn(|i| at(&bounds.high, i).max(at(point, i))),
        })
    }

    pub(crate) fn middle(&self) -> [f32; 3] {
        std::array::from_fn(|i| (at(&self.low, i) + at(&self.high, i)) / 2.0)
    }

    fn corners(&self) -> impl Iterator<Item = [f32; 3]> + '_ {
        (0..8).map(|corner| {
            std::array::from_fn(|axis| {
                if corner >> axis & 1 == 0 {
                    at(&self.low, axis)
                } else {
                    at(&self.high, axis)
                }
            })
        })
    }
}

/// A face a head-on view looks at: the box of its cells, the unit
/// direction from it to the viewer, and the screen's up.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Face {
    pub bounds: Bounds,
    pub toward: [f32; 3],
    pub up: [f32; 3],
}

/// What the camera fits: the model's frame, grown to hold every cell at
/// `centres`, with a block or without, as the TypeScript engine fits every
/// cell. Cells pulled out of a slice, and the row of metrics asked per
/// account, sit outside the frame, which is taken before they move.
/// Without a frame it is the box around the cells, and without cells one
/// cell at the origin.
pub fn bounds(frame: Option<Bounds>, centres: &[[f32; 3]]) -> Bounds {
    let around = Bounds::around(centres);
    match (frame, around) {
        (Some(frame), Some(around)) => Bounds {
            low: std::array::from_fn(|i| at(&frame.low, i).min(at(&around.low, i))),
            high: std::array::from_fn(|i| at(&frame.high, i).max(at(&around.high, i))),
        },
        (Some(only), None) | (None, Some(only)) => only,
        (None, None) => Bounds {
            low: [-0.5; 3],
            high: [0.5; 3],
        },
    }
}

/// Where the camera is: it looks at `target` from `distance` away, along
/// the direction `polar` radians down from straight above and `azimuth`
/// radians around the vertical, from `+z` towards `+x`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Pose {
    pub target: [f32; 3],
    pub polar: f32,
    pub azimuth: f32,
    pub distance: f32,
}

/// A half line: from a point, along a unit direction.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Ray {
    pub from: [f32; 3],
    pub along: [f32; 3],
}

/// The camera and whether the viewer has moved it since it was last fitted
/// to the cube.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Camera {
    pub pose: Pose,
    pub moved: bool,
}

impl Camera {
    /// The camera where it starts: looking at the middle of `bounds` from
    /// right of, above and in front of it, `MARGIN` farther than the
    /// closest it can be while every corner of `bounds` is on a canvas of
    /// `aspect` (width over height), and never nearer than 1.
    pub fn start(aspect: f32, bounds: &Bounds) -> Camera {
        let [x, y, z] = normalize(FROM);
        let towards = Pose {
            target: bounds.middle(),
            polar: y.acos(),
            azimuth: x.atan2(z),
            distance: 1.0,
        };
        Camera {
            pose: towards,
            moved: false,
        }
        .fitted_to(aspect, bounds)
    }

    /// The camera facing `face` head on, its up up, as close as it can
    /// while the whole face is on a canvas of `aspect`. Looking straight
    /// down or up, the angle around the vertical is taken from `face.up`.
    /// The camera has no roll, so a face seen from the side must have the
    /// vertical as its up; `tests/cube_front.rs` of `matrix-view` holds
    /// every front to that.
    pub fn facing(aspect: f32, face: &Face) -> Camera {
        let [x, y, z] = normalize(face.toward);
        let polar = y.clamp(-1.0, 1.0).acos();
        let [ux, _, uz] = face.up;
        let azimuth = if x.hypot(z) > 1e-6 {
            x.atan2(z)
        } else if y > 0.0 {
            (-ux).atan2(-uz)
        } else {
            ux.atan2(uz)
        };
        Camera {
            pose: Pose {
                target: face.bounds.middle(),
                polar,
                azimuth,
                distance: faced(aspect, &face.bounds, polar, azimuth),
            },
            moved: false,
        }
    }

    /// The camera after a drag of `by` (right, down) on a canvas `height`
    /// high, both in CSS pixels. A drag the canvas's height long turns a
    /// whole turn, as the TypeScript engine's `OrbitControls`. The cube
    /// turns with the pointer: right turns the camera left, and down lifts
    /// it, up to just short of straight above or below.
    pub fn dragged(self, by: [f32; 2], height: f32) -> Camera {
        if !(height.is_finite() && height > 0.0) || by == [0.0, 0.0] {
            return self;
        }
        let [right, down] = by.map(|pixels| pixels / height * std::f32::consts::TAU);
        let polar =
            (self.pose.polar - down).clamp(POLAR_MARGIN, std::f32::consts::PI - POLAR_MARGIN);
        Camera {
            pose: Pose {
                azimuth: (self.pose.azimuth - right).rem_euclid(std::f32::consts::TAU),
                polar,
                ..self.pose
            },
            moved: true,
        }
    }

    /// The camera turned by itself `angle` radians around the cube, the
    /// way a drag to the right turns it. Turning by itself is not the
    /// viewer moving the camera, so `moved` stays as it is.
    pub fn spun(self, angle: f32) -> Camera {
        Camera {
            pose: Pose {
                azimuth: (self.pose.azimuth - angle).rem_euclid(std::f32::consts::TAU),
                ..self.pose
            },
            moved: self.moved,
        }
    }

    /// The camera after zooming by `factor`, which scales the distance to
    /// the target: below 1 comes closer. As the TypeScript engine's
    /// `limitZoom`, the distance stays between half the radius of `bounds`
    /// (half its diagonal, at least 1) and three times the distance fitted
    /// from where it looks on a canvas of `aspect`, or where it already is
    /// past them. The closest is inside `bounds`, so the camera may come in
    /// among the blocks. A head-on view of `face` takes half the larger of
    /// the face's half width and half height, and three times the distance
    /// it faces it from, instead.
    pub fn zoomed(self, factor: f32, aspect: f32, bounds: &Bounds, face: Option<&Face>) -> Camera {
        if !(factor.is_finite() && factor > 0.0) || factor == 1.0 {
            return self;
        }
        let Pose { polar, azimuth, .. } = self.pose;
        let (radius, fit) = match face {
            Some(face) => {
                let facing = Camera::facing(aspect, face);
                let [_, right, up] = basis(facing.pose.polar, facing.pose.azimuth);
                let reach = [right, up].map(|axis| half_extent(&face.bounds, axis));
                (reach.into_iter().fold(0.0, f32::max), facing.pose.distance)
            }
            None => (
                (length(sub(bounds.high, bounds.low)) / 2.0).max(1.0),
                fitted(aspect, bounds, polar, azimuth),
            ),
        };
        let closest = radius * CLOSEST;
        let farthest = (fit * FARTHEST).max(closest);
        // A turn or a new aspect can leave the camera past a limit. The
        // limits then reach out to where it is, so a zoom never goes the
        // other way and the camera comes back within them a step at a time.
        let distance = self.pose.distance;
        let (closest, farthest) = (closest.min(distance), farthest.max(distance));
        Camera {
            pose: Pose {
                distance: (distance * factor).clamp(closest, farthest),
                ..self.pose
            },
            moved: true,
        }
    }

    /// The camera on a canvas that now has `aspect`. One the viewer has not
    /// moved is fitted again from where it looks; one the viewer moved
    /// stays, and `zoomed` takes its limits from the new aspect.
    pub fn resized(self, aspect: f32, bounds: &Bounds) -> Camera {
        if self.moved {
            self
        } else {
            self.fitted_to(aspect, bounds)
        }
    }

    /// The camera once the bounds change from `before` to `after`, as when
    /// accounts come in or go: fitted to `after` from where it looks, as
    /// though the viewer had not moved it. The same bounds leave it as it
    /// is.
    pub fn reframed(self, aspect: f32, before: &Bounds, after: &Bounds) -> Camera {
        if before == after {
            self
        } else {
            self.fitted_to(aspect, after)
        }
    }

    fn fitted_to(self, aspect: f32, bounds: &Bounds) -> Camera {
        let Pose { polar, azimuth, .. } = self.pose;
        Camera {
            pose: Pose {
                target: bounds.middle(),
                polar,
                azimuth,
                distance: fitted(aspect, bounds, polar, azimuth),
            },
            moved: false,
        }
    }

    /// The unit direction from the target towards the camera.
    pub fn toward(&self) -> [f32; 3] {
        back(self.pose.polar, self.pose.azimuth)
    }

    /// Where the camera is.
    pub fn position(&self) -> [f32; 3] {
        let Pose {
            target, distance, ..
        } = self.pose;
        let toward = self.toward();
        std::array::from_fn(|i| at(&target, i) + at(&toward, i) * distance)
    }

    /// The unit direction towards the light the camera carries: from above
    /// it, halfway between its up and its back, as the TypeScript engine's
    /// headlight shines from the camera's (0, 1, 0) at its (0, 0, -1).
    pub fn headlight(&self) -> [f32; 3] {
        let [back, _, up] = basis(self.pose.polar, self.pose.azimuth);
        normalize(std::array::from_fn(|i| at(&back, i) + at(&up, i)))
    }

    /// The unit direction of the screen's right, which is level.
    pub fn right(&self) -> [f32; 3] {
        let [_, right, _] = basis(self.pose.polar, self.pose.azimuth);
        right
    }

    /// The unit direction of the screen's up.
    pub fn up(&self) -> [f32; 3] {
        let [_, _, up] = basis(self.pose.polar, self.pose.azimuth);
        up
    }

    /// Where `point` is on the screen, in half heights of the screen from
    /// its middle with x right and y up, so both have one unit and x runs
    /// out to the aspect. With it, how long a cell across the line of sight
    /// is seen there. `None` for a point not in front of the camera.
    pub fn seen(&self, point: [f32; 3]) -> Option<([f32; 2], f32)> {
        let [back, right, up] = basis(self.pose.polar, self.pose.azimuth);
        let from_eye = sub(point, self.position());
        let depth = -dot(from_eye, back);
        if depth <= 0.0 || depth.is_nan() {
            return None;
        }
        let scale = 1.0 / (HALF_FOV.tan() * depth);
        Some((
            [dot(from_eye, right) * scale, dot(from_eye, up) * scale],
            scale,
        ))
    }

    /// Where a ball of `radius` around `centre` lies on the screen: the
    /// centre as `seen` gives it, and how far from it the ball reaches. A
    /// ball off the line of sight is stretched away from the middle of the
    /// screen, so this is how far its outer edge lies: tan(θ + α) − tan θ,
    /// with θ the angle of the centre off the line of sight and α the angle
    /// the ball spans. A ball that reaches the side of the camera covers
    /// everything.
    pub fn seen_ball(&self, centre: [f32; 3], radius: f32) -> Option<([f32; 2], f32)> {
        let (at, scale) = self.seen(centre)?;
        let half = HALF_FOV.tan();
        let off = at[0].hypot(at[1]) * half;
        let angle = off.atan();
        let spread = (radius * scale * half * angle.cos()).min(1.0).asin();
        if angle + spread >= std::f32::consts::FRAC_PI_2 {
            return Some((at, f32::INFINITY));
        }
        Some((at, ((angle + spread).tan() - off) / half))
    }

    /// The line of sight through `screen`, a point of the screen as `seen`
    /// gives it: from the camera, along a unit direction.
    pub fn ray(&self, screen: [f32; 2]) -> Ray {
        let Pose {
            target, distance, ..
        } = self.pose;
        let [back, right, up] = basis(self.pose.polar, self.pose.azimuth);
        let [x, y] = screen.map(|c| c * HALF_FOV.tan());
        let along = std::array::from_fn(|i| at(&right, i) * x + at(&up, i) * y - at(&back, i));
        Ray {
            from: std::array::from_fn(|i| at(&target, i) + at(&back, i) * distance),
            along: normalize(along),
        }
    }

    /// The view and projection, column-major as WebGL takes it, on a
    /// canvas of `aspect`, with depth enough for `bounds`.
    pub fn matrix(&self, aspect: f32, bounds: &Bounds) -> [f32; 16] {
        let aspect = usable(aspect);
        let Pose {
            target, distance, ..
        } = self.pose;
        let [back, right, up] = basis(self.pose.polar, self.pose.azimuth);
        let radius = reach(bounds, target);
        let eye = self.position();
        // The frame's corners are the corners of `bounds`, and the bars are
        // wider than its edges: a cell of room keeps them off the planes.
        let radius = radius + DEPTH_ROOM;
        let near = (distance - radius).max(distance / 100.0);
        let far = distance + radius;
        multiply(
            perspective(aspect, near, far),
            look_at(eye, [back, right, up]),
        )
    }
}

/// How far the farthest corner of `bounds` is from `point`.
fn reach(bounds: &Bounds, point: [f32; 3]) -> f32 {
    bounds
        .corners()
        .map(|corner| length(sub(corner, point)))
        .fold(0.0, f32::max)
}

/// A canvas with no width or height shows nothing; its aspect is taken as
/// 1 so the numbers stay finite.
fn usable(aspect: f32) -> f32 {
    if aspect.is_finite() && aspect > 0.0 {
        aspect
    } else {
        1.0
    }
}

/// The unit direction from the target towards the camera.
fn back(polar: f32, azimuth: f32) -> [f32; 3] {
    [
        polar.sin() * azimuth.sin(),
        polar.cos(),
        polar.sin() * azimuth.cos(),
    ]
}

/// The camera's unit directions for `polar` and `azimuth`: back towards it
/// from the target, the screen's right, and the screen's up. The right
/// comes from the angle around the vertical, so it stays level and defined
/// looking straight down or up, where the up is the way the azimuth points
/// away from the camera.
fn basis(polar: f32, azimuth: f32) -> [[f32; 3]; 3] {
    let back = back(polar, azimuth);
    let right = [azimuth.cos(), 0.0, -azimuth.sin()];
    [back, right, cross(back, right)]
}

/// How far from the middle of `bounds`, along the direction of `polar` and
/// `azimuth`, the camera is when every corner of `bounds` is on a canvas of
/// `aspect` with room around: `MARGIN` past just fitting, and never nearer
/// than 1. The TypeScript engine's `startView`.
fn fitted(aspect: f32, bounds: &Bounds, polar: f32, azimuth: f32) -> f32 {
    let [back, right, up] = basis(polar, azimuth);
    let middle = bounds.middle();
    let reach_y = HALF_FOV.tan();
    let reach_x = reach_y * usable(aspect);
    // A corner `x` across, `y` up and `z` towards the camera from the
    // middle is on screen once the camera is `z + |x| / reach_x` and
    // `z + |y| / reach_y` away.
    let fit = bounds
        .corners()
        .map(|corner| {
            let from_middle = sub(corner, middle);
            let [x, y, z] = [right, up, back].map(|axis| dot(from_middle, axis));
            z + (x.abs() / reach_x).max(y.abs() / reach_y)
        })
        .fold(0.0, f32::max);
    (fit * MARGIN).max(1.0)
}

/// How far from the middle of a face's `bounds`, looking head on along
/// the direction of `polar` and `azimuth`, the camera is when the face is
/// on a canvas of `aspect` with room around: `MARGIN` past just fitting
/// the face's width and height at its front, never nearer than 1, then
/// half a block more to its middle. The TypeScript engine's `frontView`.
fn faced(aspect: f32, bounds: &Bounds, polar: f32, azimuth: f32) -> f32 {
    let [_, right, up] = basis(polar, azimuth);
    let tan = HALF_FOV.tan();
    let across = half_extent(bounds, right) / (tan * usable(aspect));
    let high = half_extent(bounds, up) / tan;
    (across.max(high) * MARGIN).max(1.0) + BLOCK / 2.0
}

/// How far `bounds` reaches from its middle along the unit `axis`.
fn half_extent(bounds: &Bounds, axis: [f32; 3]) -> f32 {
    let middle = bounds.middle();
    bounds
        .corners()
        .map(|corner| dot(sub(corner, middle), axis).abs())
        .fold(0.0, f32::max)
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

/// The view from `eye` with the camera's `[back, right, up]`.
fn look_at(eye: [f32; 3], [back, right, up]: [[f32; 3]; 3]) -> [f32; 16] {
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

fn sub(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    std::array::from_fn(|i| at(&a, i) - at(&b, i))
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
