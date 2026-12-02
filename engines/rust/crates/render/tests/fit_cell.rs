use matrix_render::fit::cell::{Lettering, lettering};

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
