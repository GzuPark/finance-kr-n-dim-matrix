use matrix_render::fit::cell::{Lettering, Line, Mark, lettering, quad};

/// A block's face in the pixels of its texture: 0.8 cells at the TypeScript
/// engine's 280 pixels a cell.
const SIDE: f32 = 224.0;

/// A cell's preferred text size, 0.22 cells, in those pixels.
const PREFERRED: f32 = 0.22 * 280.0;

/// Every Hangul letter as wide as its font size, and anything else half as
/// wide, as the browser's fonts roughly are.
fn measure(text: &str, font: f32) -> f32 {
    text.chars()
        .map(|c| {
            if ('가'..='힣').contains(&c) {
                font
            } else {
                font / 2.0
            }
        })
        .sum()
}

fn texts(written: &Lettering) -> Vec<&str> {
    written
        .lines
        .iter()
        .map(|line| line.text.as_str())
        .collect()
}

fn right(line: &Line, font: f32) -> f32 {
    line.left + measure(&line.text, font)
}

#[test]
fn a_short_text_is_one_line_at_the_preferred_size_in_the_middle() {
    let written = lettering("1%", "", SIDE, measure);

    assert_eq!(texts(&written), ["1%"]);
    assert!((written.font - PREFERRED).abs() < 1e-3, "{}", written.font);
    let line = written.lines.first().expect("a line");
    assert!(
        (line.left + right(line, written.font) - SIDE).abs() < 1e-3,
        "centred"
    );
    assert!((line.middle - SIDE / 2.0).abs() < 1e-3);
    assert_eq!(written.mark, None);
}

#[test]
fn a_text_two_lines_make_much_larger_is_split_at_a_space_into_two_lines() {
    let written = lettering("연 1,800만원 한도", "", SIDE, measure);

    assert_eq!(texts(&written), ["연 1,800만원", "한도"]);
    let room = SIDE * (1.0 - 2.0 * 0.075);
    assert!((written.font - room / 6.0).abs() < 1e-3, "{}", written.font);
    let first = written.lines.first().expect("a first line");
    let second = written.lines.get(1).expect("a second line");
    let height = written.font * 1.15;
    assert!(
        (second.middle - first.middle - height).abs() < 1e-3,
        "1.15 apart"
    );
    assert!(
        (first.middle + second.middle - SIDE).abs() < 1e-3,
        "centred up and down together"
    );
}

#[test]
fn a_number_may_be_split_from_what_follows_it() {
    let written = lettering("2,000만원", "1", SIDE, measure);

    assert_eq!(texts(&written), ["2,000", "만원"]);
}

#[test]
fn a_figure_is_never_torn() {
    let written = lettering("12,345,678,900", "", SIDE, measure);

    assert_eq!(texts(&written), ["12,345,678,900"]);
}

#[test]
fn a_text_with_no_number_or_space_is_cut_where_its_lines_are_most_even() {
    let written = lettering("가나다라마바사아자", "", SIDE, measure);

    assert_eq!(texts(&written), ["가나다라", "마바사아자"]);
}

#[test]
fn a_word_shorter_than_four_letters_stays_whole() {
    let written = lettering("가나다", "1,2,3", SIDE, measure);

    assert_eq!(texts(&written), ["가나다"]);
    assert!(written.font < PREFERRED, "made smaller to fit one line");
}

#[test]
fn a_text_two_lines_would_make_less_than_a_quarter_larger_stays_one_line() {
    let written = lettering("1,000원", "", SIDE, measure);

    assert_eq!(texts(&written), ["1,000원"]);
    assert!(written.font < PREFERRED, "made smaller to fit one line");
}

#[test]
fn footnote_numbers_follow_the_last_line_a_pixel_after_it_smaller_and_raised() {
    let written = lettering("15.4%", "1,2", SIDE, measure);

    let line = written.lines.last().expect("a line");
    let Mark { font, left, middle } = written.mark.expect("numbers");
    assert!((font - written.font * 0.55).abs() < 1e-3);
    assert!(
        (left - right(line, written.font) - 1.0).abs() < 1e-3,
        "one pixel after"
    );
    assert!(
        (line.middle - middle - written.font * 0.32).abs() < 1e-3,
        "raised"
    );
    let spread = right(line, written.font) - line.left + measure("1,2", font);
    assert!(
        (line.left + spread / 2.0 - SIDE / 2.0).abs() < 1e-3,
        "the line and its numbers are centred together"
    );
}

#[test]
fn footnote_numbers_count_in_what_has_to_fit() {
    let plain = lettering("과세 3,000만원", "", SIDE, measure);
    let marked = lettering("과세 3,000만원", "1,2,3", SIDE, measure);

    assert!(marked.font < plain.font, "{} {}", marked.font, plain.font);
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
