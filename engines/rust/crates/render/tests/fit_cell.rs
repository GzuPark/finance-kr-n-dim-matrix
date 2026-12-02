use matrix_render::fit::cell::{Lettering, lettering, quad};

const SIDE: f32 = 100.0;

/// Every letter as wide as half its font size.
fn measure(text: &str, font: f32) -> f32 {
    text.chars().count() as f32 * font / 2.0
}

/// How wide the text and its numbers are together, from the left of the
/// text to the right of the numbers.
fn spread(written: &Lettering, marks: &str) -> f32 {
    if marks.is_empty() {
        written.right - written.left
    } else {
        written.mark_left + measure(marks, written.mark_font) - written.left
    }
}

#[test]
fn a_short_text_is_written_at_the_size_a_cell_prefers_in_its_middle() {
    let short = lettering("1%", "", SIDE, measure);
    let shorter = lettering("1", "", SIDE, measure);

    assert_eq!(short.font, shorter.font, "a short text is not made larger");
    assert!(short.font < SIDE / 2.0);
    assert!((short.left + short.right - SIDE).abs() < 1e-3, "centred");
}

#[test]
fn a_text_too_wide_for_the_cell_is_made_smaller_to_fit_it() {
    let short = lettering("1%", "", SIDE, measure);
    let long = lettering("연 1,800만원 한도", "", SIDE, measure);

    assert!(long.font < short.font);
    assert!(long.left > 0.0 && long.right < SIDE, "inside the cell");
    let longer = lettering("연 1,800만원 한도 안에서", "", SIDE, measure);
    assert!(
        (long.left - longer.left).abs() < 1e-3,
        "both keep the same margin"
    );
    let room = SIDE - 2.0 * long.left;
    assert!((spread(&long, "") - room).abs() < 1e-3, "as large as fits");
}

#[test]
fn footnote_numbers_follow_the_text_smaller_and_raised() {
    let marked = lettering("15.4%", "1,2", SIDE, measure);

    assert!(marked.mark_font < marked.font);
    assert!(marked.mark_left >= marked.right, "after the text");
    assert!(marked.mark_rise > 0.0, "raised");
    assert!(
        (marked.left + spread(&marked, "1,2") / 2.0 - SIDE / 2.0).abs() < 1e-3,
        "the text and its numbers are centred together"
    );
}

#[test]
fn footnote_numbers_count_in_what_has_to_fit() {
    let plain = lettering("과세 3,000만원", "", SIDE, measure);
    let marked = lettering("과세 3,000만원", "1,2,3", SIDE, measure);

    assert!(marked.font < plain.font);
    assert!((marked.left - plain.left).abs() < 1e-3, "the same margin");
    assert!(
        (spread(&marked, "1,2,3") - spread(&plain, "")).abs() < 1e-3,
        "both take the whole room"
    );
}

fn dot(a: [f32; 3], b: [f32; 3]) -> f32 {
    a.iter().zip(b).map(|(a, b)| a * b).sum()
}

fn sub(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    let ([ax, ay, az], [bx, by, bz]) = (a, b);
    [ax - bx, ay - by, az - bz]
}

/// The faces a head-on view looks at: from the left, from above with the
/// back up, and from the front.
const FACES: [([f32; 3], [f32; 3]); 3] = [
    ([-1.0, 0.0, 0.0], [0.0, 1.0, 0.0]),
    ([0.0, 1.0, 0.0], [0.0, 0.0, -1.0]),
    ([0.0, 0.0, 1.0], [0.0, 1.0, 0.0]),
];

#[test]
fn the_text_of_a_cell_covers_the_face_its_viewer_sees_just_in_front_of_it() {
    let at = [1.0, -2.0, 0.5];
    for (toward, up) in FACES {
        let corners = quad(at, toward, up, 0.8);

        for corner in corners {
            let out = dot(sub(corner, at), toward);
            assert!(out > 0.4 && out < 0.41, "{toward:?}: {out}");
        }
        let [low, _, _, high] = corners;
        let across = sub(high, low);
        assert!(
            (dot(across, up) - 0.8).abs() < 1e-5,
            "{toward:?}: as high as the face"
        );
    }
}

#[test]
fn the_text_of_a_cell_reads_left_to_right_and_upright_to_its_viewer() {
    for (toward, up) in FACES {
        let ([ux, uy, uz], [tx, ty, tz]) = (up, toward);
        let right = [uy * tz - uz * ty, uz * tx - ux * tz, ux * ty - uy * tx];
        let [left_bottom, right_bottom, left_top, _] = quad([0.0; 3], toward, up, 0.8);

        assert!(
            dot(sub(right_bottom, left_bottom), right) > 0.79,
            "{toward:?}"
        );
        assert!(dot(sub(left_top, left_bottom), up) > 0.79, "{toward:?}");
    }
}
