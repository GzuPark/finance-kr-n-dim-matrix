use matrix_render::fit::{Area, Disc, Title, label, place};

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
