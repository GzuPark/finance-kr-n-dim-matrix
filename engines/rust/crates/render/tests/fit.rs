use matrix_render::axes::{Corner, bars, choose_corner};
use matrix_render::camera::{Bounds, Camera, bounds};
use matrix_render::fit::{Area, Disc, Label, Title, label, place, room, titles};
use matrix_render::instances::Block;
use matrix_render::mesh::{BLOCK, BLOCK_ROUNDING};
use matrix_view::Tone;

const MIDDLE: [f32; 2] = [0.0, 0.0];
const SIZE: [f32; 2] = [1.0, 0.5];

fn title(from: [f32; 2], to: [f32; 2]) -> Title {
    Title {
        from,
        to,
        size: SIZE,
    }
}

fn only(titles: &[Title], blocks: &[Disc]) -> Option<Area> {
    let placed = place(titles, MIDDLE, 1.0, blocks);
    assert_eq!(placed.len(), titles.len());
    placed.first().copied().flatten()
}

fn middle_of(Area { low, high }: Area) -> [f32; 2] {
    let ([lx, ly], [hx, hy]) = (low, high);
    [(lx + hx) / 2.0, (ly + hy) / 2.0]
}

fn touches(Area { low, high }: Area, disc: Disc) -> bool {
    let ([lx, ly], [hx, hy], [cx, cy]) = (low, high, disc.centre);
    (cx.clamp(lx, hx) - cx).hypot(cy.clamp(ly, hy) - cy) <= disc.radius
}

fn overlap(a: Area, b: Area) -> bool {
    let ([alx, aly], [ahx, ahy]) = (a.low, a.high);
    let ([blx, bly], [bhx, bhy]) = (b.low, b.high);
    alx < bhx && blx < ahx && aly < bhy && bly < ahy
}

#[test]
fn a_title_starts_just_past_the_end_of_a_bar_running_sideways_and_is_centred_on_it() {
    let area = only(&[title([1.0, 0.0], [3.0, 0.0])], &[]).expect("placed");

    assert!(area.low[0] > 3.0 && area.low[0] < 3.3, "{area:?}");
    assert_eq!(area.high[0] - area.low[0], SIZE[0]);
    assert!(middle_of(area)[1].abs() < 1e-6, "{area:?}");
}

#[test]
fn a_title_of_a_bar_running_left_ends_just_past_it() {
    let area = only(&[title([-1.0, 0.0], [-3.0, 0.0])], &[]).expect("placed");

    assert!(area.high[0] < -3.0 && area.high[0] > -3.3, "{area:?}");
    assert!(middle_of(area)[1].abs() < 1e-6, "{area:?}");
}

#[test]
fn a_title_of_a_bar_running_up_sits_above_it_and_is_centred_across_it() {
    let area = only(&[title([1.0, 1.0], [1.0, 3.0])], &[]).expect("placed");

    assert!(area.low[1] > 3.0 && area.low[1] < 3.3, "{area:?}");
    assert!((middle_of(area)[0] - 1.0).abs() < 1e-6, "{area:?}");
}

#[test]
fn a_title_of_a_bar_running_on_a_slant_keeps_its_near_corner_at_the_end() {
    let area = only(&[title([1.0, -1.0], [-1.0, 1.0])], &[]).expect("placed");

    assert!(area.high[0] < -1.0 && area.high[0] > -1.3, "{area:?}");
    assert!(area.low[1] > 1.0 && area.low[1] < 1.3, "{area:?}");
}

#[test]
fn a_title_of_a_bar_seen_end_on_leaves_away_from_the_middle() {
    let area = only(&[title([2.0, 2.0], [2.01, 2.0])], &[]).expect("placed");

    assert!(area.low[0] > 2.0 && area.low[1] > 2.0, "{area:?}");
}

#[test]
fn a_title_of_a_bar_running_towards_the_middle_leaves_away_from_the_middle() {
    let area = only(&[title([2.0, 4.0], [2.0, 2.0])], &[]).expect("placed");

    assert!(area.low[0] > 2.0 && area.low[1] > 2.0, "{area:?}");
}

#[test]
fn a_title_that_would_sit_on_a_block_is_pushed_out_along_its_bar() {
    let block = Disc {
        centre: [3.5, 0.0],
        radius: 0.4,
    };
    let free = only(&[title([1.0, 0.0], [3.0, 0.0])], &[]).expect("placed");
    let area = only(&[title([1.0, 0.0], [3.0, 0.0])], &[block]).expect("placed");

    assert!(touches(free, block), "the block is in the way: {free:?}");
    assert!(!touches(area, block), "{area:?}");
    assert!(area.low[0] > free.low[0], "{area:?}");
    assert!(
        middle_of(area)[1].abs() < 1e-6,
        "still along the bar: {area:?}"
    );
}

#[test]
fn a_title_that_no_push_clears_of_the_blocks_is_hidden() {
    let block = Disc {
        centre: [5.0, 0.0],
        radius: 3.0,
    };

    assert_eq!(only(&[title([1.0, 0.0], [3.0, 0.0])], &[block]), None);
}

#[test]
fn a_title_does_not_sit_on_one_placed_before_it() {
    let titles = [title([1.0, 0.0], [3.0, 0.0]), title([1.0, 0.1], [3.0, 0.1])];
    let placed = place(&titles, MIDDLE, 1.0, &[]);
    let first = placed
        .first()
        .copied()
        .flatten()
        .expect("the first is placed");
    let second = placed.get(1).copied().flatten();

    assert!(
        second.is_none_or(|second| !overlap(first, second)),
        "{placed:?}"
    );
}

#[test]
fn the_gap_and_the_push_grow_with_the_length_of_a_cell_on_the_screen() {
    let block = Disc {
        centre: [3.5, 0.0],
        radius: 0.4,
    };
    let at_one = place(&[title([1.0, 0.0], [3.0, 0.0])], MIDDLE, 1.0, &[]);
    let at_two = place(&[title([1.0, 0.0], [3.0, 0.0])], MIDDLE, 2.0, &[]);
    let pushed = place(&[title([1.0, 0.0], [3.0, 0.0])], MIDDLE, 2.0, &[block]);
    let gap = |placed: &[Option<Area>]| placed[0].expect("placed").low[0] - 3.0;

    assert!((gap(&at_two) - 2.0 * gap(&at_one)).abs() < 1e-5);
    assert!(pushed[0].is_some_and(|area| !touches(area, block)));
}

/// Measures as a browser font would that is `share` of its size wide per
/// letter, and keeps the sizes it was asked at.
fn measuring(share: f32, sizes: &std::cell::RefCell<Vec<f32>>) -> impl Fn(&str, f32) -> f32 {
    move |text: &str, font: f32| {
        sizes.borrow_mut().push(font);
        text.chars().count() as f32 * share * font
    }
}

#[test]
fn a_label_is_as_high_as_asked_and_holds_the_measured_text_with_room_around_it() {
    let sizes = std::cell::RefCell::new(Vec::new());
    let label = label("계좌", 64.0, measuring(1.0, &sizes));
    let font = sizes.borrow().first().copied().expect("measured");

    assert_eq!(label.font, font);
    assert_eq!(label.height, 64);
    assert!(label.font < 64.0, "{label:?}");
    assert!(label.left > 0.0, "{label:?}");
    assert!(
        label.width as f32 >= 2.0 * font + 2.0 * label.left,
        "{label:?}"
    );
}

#[test]
fn a_wider_text_makes_a_wider_label() {
    let sizes = std::cell::RefCell::new(Vec::new());

    let narrow = label("항목", 64.0, measuring(0.5, &sizes));
    let wide = label("항목", 64.0, measuring(1.0, &sizes));

    assert!(wide.width > narrow.width, "{narrow:?} {wide:?}");
}

#[test]
fn a_label_twice_as_high_is_twice_as_wide() {
    let sizes = std::cell::RefCell::new(Vec::new());

    let one = label("상품", 64.0, measuring(1.0, &sizes));
    let two = label("상품", 128.0, measuring(1.0, &sizes));

    assert!(two.width.abs_diff(one.width * 2) <= 1, "{one:?} {two:?}");
}

#[test]
fn a_title_on_the_screen_is_a_fixed_number_of_cells_high_and_has_the_shape_of_its_label() {
    let sizes = std::cell::RefCell::new(Vec::new());
    let label = label("계좌", 64.0, measuring(1.0, &sizes));

    let [width, height] = label.size(1.0);
    let [twice_width, twice_height] = label.size(2.0);

    assert!((width / height - label.width as f32 / label.height as f32).abs() < 1e-5);
    assert_eq!([twice_width, twice_height], [width * 2.0, height * 2.0]);
}

/// A cube of 4 × 3 × 5 blocks around the origin, and its frame 0.6 cells
/// past the outer blocks' centres.
fn cube() -> (Bounds, Vec<[f32; 3]>) {
    let mut blocks = Vec::new();
    for x in 0..4 {
        for y in 0..3 {
            for z in 0..5 {
                blocks.push([x as f32 - 1.5, y as f32 - 1.0, z as f32 - 2.0]);
            }
        }
    }
    let frame = Bounds {
        low: [-2.1, -1.6, -2.6],
        high: [2.1, 1.6, 2.6],
    };
    (frame, blocks)
}

/// Labels of three letters at a font as wide as it is high.
fn labels() -> Vec<Label> {
    let sizes = std::cell::RefCell::new(Vec::new());
    ["계좌", "상품", "항목"]
        .map(|text| label(text, 64.0, measuring(1.0, &sizes)))
        .to_vec()
}

fn fitted(aspect: f32) -> (Camera, Bounds, Vec<[f32; 3]>) {
    let (frame, blocks) = cube();
    let cells: Vec<Block> = blocks
        .iter()
        .map(|&at| Block {
            at,
            tone: Tone::Value,
        })
        .collect();
    let bounds = bounds(Some(frame), &cells).including(&room(&frame, &labels()));
    (Camera::start(aspect, &bounds), frame, blocks)
}

fn corner_of(camera: &Camera, previous: Option<Corner>) -> Corner {
    choose_corner(camera.toward(), camera.right(), previous)
}

#[test]
fn at_the_start_view_every_title_is_whole_on_a_wide_a_square_and_a_tall_screen() {
    for aspect in [2.0, 1.0, 0.5] {
        let (camera, frame, blocks) = fitted(aspect);
        let placed = titles(
            &camera,
            &frame,
            corner_of(&camera, None),
            &labels(),
            &blocks,
        );

        assert_eq!(placed.len(), 3);
        for area in placed {
            let area = area.expect("every title shows at the start view");
            let ([lx, ly], [hx, hy]) = (area.low, area.high);
            assert!(
                lx >= -aspect && hx <= aspect && ly >= -1.0 && hy <= 1.0,
                "aspect {aspect}: {area:?}"
            );
        }
    }
}

/// How far a block's outline reaches from its centre at most, in cells: a
/// box 0.8 on a side rounded by 0.07, seen along a diagonal of its core.
const OUTLINE: f32 = (BLOCK / 2.0 - BLOCK_ROUNDING) * 1.732_050_8 + BLOCK_ROUNDING;

/// The blocks of `cube` with one outer slice pulled two cells out along
/// `axis`, the way DISPLAY.md pulls a slice: accounts left, products up,
/// metrics forward. The frame stays.
fn pulled(axis: usize) -> Vec<[f32; 3]> {
    let (_, blocks) = cube();
    let (outer, way) = match axis {
        0 => (-1.5, -2.0),
        1 => (1.0, 2.0),
        _ => (2.0, 2.0),
    };
    blocks
        .into_iter()
        .map(|mut block| {
            if let Some(at) = block.get_mut(axis)
                && *at == outer
            {
                *at += way;
            }
            block
        })
        .collect()
}

#[test]
fn all_the_way_round_every_title_shown_is_past_the_end_of_its_bar_and_off_every_block() {
    let (start, frame, whole) = fitted(1.0);
    for blocks in [whole, pulled(0), pulled(1), pulled(2)] {
        let mut corner = None;
        for step in 0..32 {
            let camera = start.spun(step as f32 * std::f32::consts::TAU / 32.0);
            let chosen = corner_of(&camera, corner);
            corner = Some(chosen);
            let placed = titles(&camera, &frame, chosen, &labels(), &blocks);
            let unit = camera.seen(camera.pose.target).expect("in front").1;
            assert!(
                placed.iter().flatten().count() >= 2,
                "step {step}: {placed:?}"
            );

            for (area, [_, end]) in placed.into_iter().zip(bars(&frame, chosen)) {
                let Some(area) = area else { continue };
                let (end, _) = camera.seen(end).expect("in front");
                let off_end = distance_to(area, end);
                assert!(
                    off_end > 0.0 && off_end < 1.6 * unit,
                    "step {step}: {off_end} from the end"
                );
                for block in &blocks {
                    let (centre, scale) = camera.seen(*block).expect("in front");
                    assert!(
                        distance_to(area, centre) > OUTLINE * scale,
                        "step {step}: {area:?} is on a block at {block:?}"
                    );
                }
            }
        }
    }
}

fn distance_to(Area { low, high }: Area, [x, y]: [f32; 2]) -> f32 {
    let ([lx, ly], [hx, hy]) = (low, high);
    (x.clamp(lx, hx) - x).hypot(y.clamp(ly, hy) - y)
}

#[test]
fn a_title_is_as_high_as_a_cell_seen_at_the_middle_of_the_frame_wherever_the_camera_looks() {
    let (frame, blocks) = cube();
    let aside = frame.including(&[[0.0, 0.0, 30.0]]);
    let camera = Camera::start(1.0, &aside);
    let (_, unit) = camera.seen([0.0, 0.0, 0.0]).expect("in front");
    let labels = labels();

    let placed = titles(&camera, &frame, corner_of(&camera, None), &labels, &blocks);

    for (area, label) in placed.into_iter().zip(&labels) {
        let area = area.expect("shown");
        let [_, height] = label.size(unit);
        assert!(
            (area.high[1] - area.low[1] - height).abs() < 1e-5,
            "{area:?} {height}"
        );
    }
}

/// Points on the surface of a block around `centre` whose hull is its
/// outline: a core reaching `core` from its centre each way, swept by a
/// ball of `BLOCK_ROUNDING`.
fn outline_points(centre: [f32; 3]) -> Vec<[f32; 3]> {
    let core = BLOCK / 2.0 - BLOCK_ROUNDING;
    let mut points = Vec::new();
    for corner in 0..8 {
        let offset = [1, 2, 4].map(|bit| if corner & bit == 0 { -core } else { core });
        for direction in 0..27 {
            let [x, y, z] =
                [direction % 3, direction / 3 % 3, direction / 9].map(|step| step as f32 - 1.0);
            let length = (x * x + y * y + z * z).sqrt();
            if length == 0.0 {
                continue;
            }
            let [cx, cy, cz] = centre;
            let [ox, oy, oz] = offset;
            let round = BLOCK_ROUNDING / length;
            points.push([
                cx + ox + x * round,
                cy + oy + y * round,
                cz + oz + z * round,
            ]);
        }
    }
    points
}

/// Whether `area` and the convex hull of `points` share any point: no edge
/// of `area` and no line through two of `points` separates them.
fn covers(area: Area, points: &[[f32; 2]]) -> bool {
    let ([lx, ly], [hx, hy]) = (area.low, area.high);
    let corners = [[lx, ly], [hx, ly], [hx, hy], [lx, hy]];
    let apart = |axis: [f32; 2]| {
        let along = |p: &[f32; 2]| p[0] * axis[0] + p[1] * axis[1];
        let (a_low, a_high) = corners
            .iter()
            .map(along)
            .fold((f32::MAX, f32::MIN), |(l, h), v| (l.min(v), h.max(v)));
        let (b_low, b_high) = points
            .iter()
            .map(along)
            .fold((f32::MAX, f32::MIN), |(l, h), v| (l.min(v), h.max(v)));
        a_high < b_low || b_high < a_low
    };
    if apart([1.0, 0.0]) || apart([0.0, 1.0]) {
        return false;
    }
    for (i, p) in points.iter().enumerate() {
        for q in points.iter().skip(i + 1) {
            if apart([q[1] - p[1], p[0] - q[0]]) {
                return false;
            }
        }
    }
    true
}

#[test]
fn close_up_all_the_way_round_every_title_shown_is_off_the_outline_of_every_block() {
    let (start, frame, whole) = fitted(1.0);
    let close = start.zoomed(0.5, 1.0, &frame, None);
    for blocks in [whole, pulled(0), pulled(1), pulled(2)] {
        let mut corner = None;
        for step in 0..32 {
            let camera = close.spun(step as f32 * std::f32::consts::TAU / 32.0);
            let chosen = corner_of(&camera, corner);
            corner = Some(chosen);
            let placed = titles(&camera, &frame, chosen, &labels(), &blocks);
            for area in placed.into_iter().flatten() {
                for block in &blocks {
                    let outline: Vec<[f32; 2]> = outline_points(*block)
                        .into_iter()
                        .filter_map(|point| camera.seen(point).map(|(at, _)| at))
                        .collect();
                    assert!(
                        !covers(area, &outline),
                        "step {step}: {area:?} is on a block at {block:?}"
                    );
                }
            }
        }
    }
}

#[test]
fn the_start_leaves_room_for_each_title_a_little_bigger_than_it_as_the_typescript_engine_does() {
    let (frame, _) = cube();
    let labels = labels();
    let start = Camera::start(1.0, &frame);
    let (right, up) = (start.right(), start.up());
    let dot = |a: [f32; 3], b: [f32; 3]| a.iter().zip(b).map(|(a, b)| a * b).sum::<f32>();

    let corners = room(&frame, &labels);

    assert_eq!(corners.len(), 3 * 4);
    for (box_, label) in corners.chunks(4).zip(&labels) {
        let spread = |axis| {
            let along: Vec<f32> = box_.iter().map(|&corner| dot(corner, axis)).collect();
            along.iter().copied().fold(f32::MIN, f32::max)
                - along.iter().copied().fold(f32::MAX, f32::min)
        };
        let [width, height] = label.size(1.0);
        assert!(
            (spread(right) - width * 1.15).abs() < 1e-4,
            "{} {width}",
            spread(right)
        );
        assert!(
            (spread(up) - height * 1.15).abs() < 1e-4,
            "{} {height}",
            spread(up)
        );
    }
}
