use matrix_render::fit::{Area, Disc, Title, place};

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
