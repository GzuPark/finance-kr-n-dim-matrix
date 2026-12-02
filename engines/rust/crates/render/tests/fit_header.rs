use matrix_render::fit::header::{Name, label, place, size};

const LEFT: [f32; 2] = [-1.0, 0.0];
const UP: [f32; 2] = [0.0, 1.0];
const DOWN: [f32; 2] = [0.0, -1.0];

fn name(at: [f32; 2], away: [f32; 2], width: f32) -> Name {
    Name {
        at,
        away,
        size: [width, 0.3],
    }
}

fn xs(corners: &[[f32; 2]; 4]) -> [f32; 2] {
    let all = corners.map(|[x, _]| x);
    [
        all.iter().copied().fold(f32::MAX, f32::min),
        all.iter().copied().fold(f32::MIN, f32::max),
    ]
}

fn ys(corners: &[[f32; 2]; 4]) -> [f32; 2] {
    let all = corners.map(|[_, y]| y);
    [
        all.iter().copied().fold(f32::MAX, f32::min),
        all.iter().copied().fold(f32::MIN, f32::max),
    ]
}

#[test]
fn a_row_name_ends_by_the_face_and_grows_away_from_it_level_with_its_row() {
    let placed = place(&[name([-2.0, 1.0], LEFT, 2.5)])
        .first()
        .copied()
        .flatten()
        .expect("one name");

    let [left, right] = xs(&placed);
    assert!(right > -2.0 && right < -1.4, "near the cells: {right}");
    assert!((right - left - 2.5).abs() < 1e-5, "grows to the left");
    let [low, high] = ys(&placed);
    assert!(
        ((low + high) / 2.0 - 1.0).abs() < 1e-5,
        "level with its row"
    );
    let [left_bottom, right_bottom, left_top, _] = placed;
    assert!(
        right_bottom[0] > left_bottom[0] && left_top[1] > left_bottom[1],
        "reads left to right, upright"
    );
}

#[test]
fn short_column_names_stand_upright_centred_over_their_columns() {
    let placed: Vec<_> = place(&[name([0.0, 2.0], UP, 0.8), name([1.0, 2.0], UP, 0.5)])
        .into_iter()
        .flatten()
        .collect();

    for (corners, column) in placed.iter().zip([0.0, 1.0]) {
        let [left, right] = xs(corners);
        assert!(
            ((left + right) / 2.0 - column).abs() < 1e-5,
            "centred on {column}"
        );
        let [low, _] = ys(corners);
        assert!(low > 1.4 && low < 2.0, "just above the cells: {low}");
        let [left_bottom, right_bottom, ..] = *corners;
        assert!((right_bottom[1] - left_bottom[1]).abs() < 1e-5, "level");
    }
}

#[test]
fn when_one_column_name_is_wider_than_a_cell_every_column_name_leans_away() {
    let placed: Vec<_> = place(&[name([0.0, 2.0], UP, 0.5), name([1.0, 2.0], UP, 3.0)])
        .into_iter()
        .flatten()
        .collect();

    for (corners, column) in placed.iter().zip([0.0, 1.0]) {
        let [left_bottom, right_bottom, ..] = *corners;
        let rise = right_bottom[1] - left_bottom[1];
        let run = right_bottom[0] - left_bottom[0];
        assert!(
            (rise - run).abs() < 1e-4 && rise > 0.0,
            "leans up at 45 degrees"
        );
        let [left, _] = xs(corners);
        assert!(
            (left - column).abs() < 0.3,
            "starts at its column {column}: {left}"
        );
    }
}

#[test]
fn names_under_the_face_lean_down_away_from_it() {
    let placed: Vec<_> = place(&[name([0.0, -3.0], DOWN, 3.0)])
        .into_iter()
        .flatten()
        .collect();

    let [left_bottom, right_bottom, ..] = placed[0];
    assert!(right_bottom[1] < left_bottom[1], "leans down");
    let [_, high] = ys(&placed[0]);
    assert!(high < -2.4, "below the cells: {high}");
}

#[test]
fn leaning_names_of_next_columns_do_not_overlap() {
    let placed: Vec<_> = place(&[name([0.0, 2.0], UP, 3.0), name([1.0, 2.0], UP, 3.0)])
        .into_iter()
        .flatten()
        .collect();

    let across = |corners: &[[f32; 2]; 4]| corners.map(|[x, y]| (x - y) / 2f32.sqrt());
    let [a, b] = [across(&placed[0]), across(&placed[1])];
    let (a_high, b_low) = (
        a.iter().copied().fold(f32::MIN, f32::max),
        b.iter().copied().fold(f32::MAX, f32::min),
    );
    assert!(a_high < b_low, "apart across the lean: {a_high} {b_low}");
}

/// Every letter as wide as its font size.
fn measure(text: &str, font: f32) -> f32 {
    text.chars().count() as f32 * font
}

/// The TypeScript engine's pixels a cell for the text beside a face.
const DENSITY: f32 = 280.0;

#[test]
fn a_name_is_written_0_2_cells_high_with_0_04_cells_of_room_round_it() {
    let written = label("계좌", measure);

    assert!(
        (written.font - 0.2 * DENSITY).abs() < 1e-3,
        "{}",
        written.font
    );
    assert!((written.left - 0.04 * DENSITY).abs() < 1e-3);
    let [width, height] = size(&written);
    assert!(
        (width - (2.0 * 0.2 + 0.08)).abs() <= 1.0 / DENSITY,
        "{width}"
    );
    assert!(
        (height - (0.2 * 1.15 + 0.04)).abs() <= 1.0 / DENSITY,
        "{height}"
    );
}

#[test]
fn a_long_name_is_made_smaller_to_be_3_2_cells_wide() {
    let written = label(&"가".repeat(20), measure);

    assert!(
        (written.font - 0.16 * DENSITY).abs() < 1e-3,
        "{}",
        written.font
    );
    let [width, _] = size(&written);
    assert!((width - (3.2 + 0.08)).abs() <= 1.0 / DENSITY, "{width}");
}

#[test]
fn a_very_long_name_is_made_no_smaller_than_0_15_cells_and_may_be_wider() {
    let written = label(&"가".repeat(40), measure);

    assert!(
        (written.font - 0.15 * DENSITY).abs() < 1e-3,
        "{}",
        written.font
    );
    let [width, _] = size(&written);
    assert!(width > 3.2, "{width}");
}

#[test]
fn leaning_names_turn_about_the_middle_of_their_left_side_as_the_typescript_engine_turns_them() {
    let placed: Vec<_> = place(&[name([0.0, 2.0], UP, 3.0), name([0.0, -3.0], DOWN, 3.0)])
        .into_iter()
        .flatten()
        .collect();

    for (corners, origin) in placed.iter().zip([[0.0, 1.55], [0.0, -2.55]]) {
        let [left_bottom, _, left_top, _] = *corners;
        let middle = [
            (left_bottom[0] + left_top[0]) / 2.0,
            (left_bottom[1] + left_top[1]) / 2.0,
        ];
        assert!(
            (middle[0] - origin[0]).abs() < 1e-4 && (middle[1] - origin[1]).abs() < 1e-4,
            "{middle:?} on {origin:?}"
        );
    }
}

#[test]
fn leaning_names_keep_clear_of_the_faces_of_the_blocks() {
    let placed: Vec<_> = place(&[name([0.0, 2.0], UP, 3.0), name([0.0, -3.0], DOWN, 3.0)])
        .into_iter()
        .flatten()
        .collect();

    let [above, below] =
        [placed.first(), placed.get(1)].map(|corners| ys(corners.expect("placed")));
    assert!(above[0] > 1.4, "above the top blocks: {}", above[0]);
    assert!(below[1] < -2.4, "below the bottom blocks: {}", below[1]);
}

#[test]
fn a_name_growing_neither_sideways_nor_up_nor_down_has_no_place() {
    let placed = place(&[name([0.0, 2.0], [0.0, 0.0], 1.0), name([1.0, 2.0], UP, 0.5)]);

    assert!(placed.first().is_some_and(Option::is_none));
    assert!(placed.get(1).is_some_and(Option::is_some));
}
