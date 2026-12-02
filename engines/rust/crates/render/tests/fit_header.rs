use matrix_render::fit::Label;
use matrix_render::fit::header::{Name, place, size};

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

#[test]
fn a_name_is_as_high_as_names_are_and_as_wide_as_its_label() {
    let label = Label {
        width: 200,
        height: 64,
        font: 37.0,
        left: 6.0,
    };

    let [width, height] = size(&label);
    assert!((width / height - 200.0 / 64.0).abs() < 1e-4);
}

#[test]
fn a_very_long_name_is_made_smaller_to_a_most_width() {
    let long = Label {
        width: 6400,
        height: 64,
        font: 37.0,
        left: 6.0,
    };
    let short = Label { width: 200, ..long };

    let [width, height] = size(&long);
    let [_, usual] = size(&short);
    assert!(height < usual, "smaller");
    assert!((width / height - 100.0).abs() < 1e-3, "keeps its shape");
    assert!(width <= 3.2 + 1e-4, "{width}");
}

#[test]
fn leaning_names_keep_clear_of_the_edge_of_the_cells() {
    let placed: Vec<_> = place(&[name([0.0, 2.0], UP, 3.0), name([0.0, -3.0], DOWN, 3.0)])
        .into_iter()
        .flatten()
        .collect();

    let [above, below] =
        [placed.first(), placed.get(1)].map(|corners| ys(corners.expect("placed")));
    assert!(above[0] > 1.5, "above the top edge: {}", above[0]);
    assert!(below[1] < -2.5, "below the bottom edge: {}", below[1]);
}

#[test]
fn a_name_growing_neither_sideways_nor_up_nor_down_has_no_place() {
    let placed = place(&[name([0.0, 2.0], [0.0, 0.0], 1.0), name([1.0, 2.0], UP, 0.5)]);

    assert!(placed.first().is_some_and(Option::is_none));
    assert!(placed.get(1).is_some_and(Option::is_some));
}
