use std::collections::BTreeMap;

use matrix_render::camera::{Bounds, Pose};
use matrix_render::motion::{
    DURATION, Heading, Key, Letter, Movement, Picture, Shown, Spot, Tag, duration, ease,
};
use matrix_view::Tone;

fn key(account: &str, metric: &str) -> Key {
    Key {
        account: account.to_owned(),
        product: Some("stock".to_owned()),
        metric: metric.to_owned(),
    }
}

fn shown(at: [f32; 3]) -> Shown {
    Shown {
        at,
        tone: Tone::Value,
        opacity: 1.0,
    }
}

fn pose(azimuth: f32, distance: f32) -> Pose {
    Pose {
        target: [0.0, 0.0, 0.0],
        polar: 1.0,
        azimuth,
        distance,
    }
}

fn picture(blocks: &[(Key, [f32; 3])], pose: Pose) -> Picture {
    Picture {
        blocks: blocks
            .iter()
            .map(|(key, at)| (key.clone(), shown(*at)))
            .collect::<BTreeMap<_, _>>(),
        pose,
        frame: None,
        letters: BTreeMap::new(),
        headings: BTreeMap::new(),
    }
}

/// A movement over `DURATION` from a cube of a kept and a leaving cell to
/// one of the kept cell, moved, and a new cell.
fn movement() -> Movement {
    let from = picture(
        &[
            (key("isa", "a"), [0.0, 0.0, 0.0]),
            (key("gone", "a"), [1.0, 0.0, 0.0]),
        ],
        pose(0.0, 10.0),
    );
    let to = picture(
        &[
            (key("isa", "a"), [2.0, 0.0, 0.0]),
            (key("new", "a"), [0.0, 3.0, 0.0]),
        ],
        pose(1.0, 20.0),
    );
    Movement::new(from, to, 100.0, DURATION)
}

fn block(picture: &Picture, key: &Key) -> Option<Shown> {
    picture.blocks.get(key).copied()
}

#[test]
fn the_easing_starts_and_ends_still_and_is_half_way_at_the_middle() {
    assert_eq!(ease(0.0), 0.0);
    assert_eq!(ease(1.0), 1.0);
    assert_eq!(ease(0.5), 0.5);
    assert!(ease(0.05) < 0.05 && ease(0.95) > 0.95);
    assert_eq!(ease(-1.0), 0.0);
    assert_eq!(ease(2.0), 1.0);
}

#[test]
fn a_change_of_model_takes_the_time_display_md_gives() {
    assert_eq!(DURATION, 450.0);
    assert_eq!(duration(false), DURATION);
}

#[test]
fn a_cell_in_both_models_moves_from_its_place_to_its_new_one() {
    let movement = movement();
    let kept = key("isa", "a");

    assert_eq!(
        block(&movement.at(100.0), &kept).expect("drawn").at,
        [0.0, 0.0, 0.0]
    );
    assert_eq!(
        block(&movement.at(325.0), &kept).expect("drawn").at,
        [1.0, 0.0, 0.0]
    );
    assert_eq!(
        block(&movement.at(550.0), &kept).expect("drawn").at,
        [2.0, 0.0, 0.0]
    );
    assert_eq!(
        block(&movement.at(325.0), &kept).expect("drawn").opacity,
        1.0
    );
}

#[test]
fn a_new_cell_fades_in_at_its_place_and_a_gone_one_fades_out_at_its_own() {
    let movement = movement();
    let (new, gone) = (key("new", "a"), key("gone", "a"));
    let half = movement.at(325.0);

    assert_eq!(
        block(&movement.at(100.0), &new).expect("drawn").opacity,
        0.0
    );
    let (new_half, gone_half) = (
        block(&half, &new).expect("drawn"),
        block(&half, &gone).expect("drawn"),
    );
    assert_eq!(new_half.at, [0.0, 3.0, 0.0]);
    assert!((new_half.opacity - 0.12).abs() < 1e-6, "{new_half:?}");
    assert_eq!(gone_half.at, [1.0, 0.0, 0.0]);
    assert!((gone_half.opacity - 0.12).abs() < 1e-6, "{gone_half:?}");
    assert_eq!(
        block(&movement.at(100.0), &gone).expect("drawn").opacity,
        1.0
    );
}

/// How opaque a block is at a quarter, half and three quarters of a
/// movement from `from` to `to` opaque; not a number where it is not drawn.
fn fading(from: Option<f32>, to: Option<f32>) -> [f32; 3] {
    let cell = key("isa", "a");
    let picture = |opacity: Option<f32>| {
        let mut picture = picture(&[], pose(0.0, 10.0));
        if let Some(opacity) = opacity {
            picture.blocks.insert(
                cell.clone(),
                Shown {
                    opacity,
                    ..shown([0.0; 3])
                },
            );
        }
        picture
    };
    let movement = Movement::new(picture(from), picture(to), 0.0, DURATION);
    [0.25, 0.5, 0.75].map(|share| {
        block(&movement.at(DURATION * share), &cell).map_or(f32::NAN, |shown| shown.opacity)
    })
}

fn near(got: [f32; 3], wanted: [f32; 3]) -> bool {
    got.iter()
        .zip(wanted)
        .all(|(got, wanted)| (got - wanted).abs() < 1e-5)
}

#[test]
fn a_kept_block_is_where_the_typescript_engines_eased_movement_puts_it() {
    let movement = movement();
    let kept = key("isa", "a");

    let x = [0.25, 0.5, 0.75].map(|share| {
        block(&movement.at(100.0 + DURATION * share), &kept).map_or(f32::NAN, |shown| shown.at[0])
    });
    assert!(near(x, [0.125, 1.0, 1.875]), "{x:?}");
}

#[test]
fn a_block_fades_along_the_typescript_engines_bent_curve_through_faint() {
    let coming = fading(None, Some(1.0));
    assert!(near(coming, [0.015, 0.12, 0.89]), "coming {coming:?}");
    let going = fading(Some(1.0), None);
    assert!(near(going, [0.89, 0.12, 0.015]), "going {going:?}");
    let dimming = fading(Some(1.0), Some(0.12));
    assert!(near(dimming, [0.945, 0.56, 0.175]), "dimming {dimming:?}");
    let faint_going = fading(Some(0.12), None);
    assert!(
        near(faint_going, [0.1125, 0.06, 0.0075]),
        "faint going {faint_going:?}"
    );
}

#[test]
fn once_over_the_movement_shows_the_new_model_and_only_it() {
    let movement = movement();

    assert!(!movement.done(549.0));
    assert!(movement.done(550.0));
    assert_eq!(movement.at(550.0), movement.to);
    assert_eq!(movement.at(9999.0), movement.to);
}

#[test]
fn the_camera_moves_with_the_cells() {
    let movement = movement();
    let half = movement.at(325.0).pose;

    assert_eq!(movement.at(100.0).pose, pose(0.0, 10.0));
    assert!((half.azimuth - 0.5).abs() < 1e-6, "{half:?}");
    assert!((half.distance - 15.0).abs() < 1e-4, "{half:?}");
}

#[test]
fn the_camera_turns_the_shorter_way_round() {
    let tau = std::f32::consts::TAU;
    let from = picture(&[], pose(0.1, 10.0));
    let to = picture(&[], pose(tau - 0.1, 10.0));
    let half = Movement::new(from, to, 0.0, DURATION)
        .at(DURATION / 2.0)
        .pose;

    assert!(
        half.azimuth
            .rem_euclid(tau)
            .min(tau - half.azimuth.rem_euclid(tau))
            < 1e-5,
        "{half:?}"
    );
}

#[test]
fn the_frame_of_the_new_view_shows_at_once() {
    let mut from = picture(&[], pose(0.0, 10.0));
    let mut to = picture(&[], pose(0.0, 10.0));
    from.frame = Some(Bounds {
        low: [0.0; 3],
        high: [2.0; 3],
    });
    to.frame = Some(Bounds {
        low: [-2.0; 3],
        high: [4.0; 3],
    });

    let movement = Movement::new(from, to, 0.0, DURATION);

    let new = Some(Bounds {
        low: [-2.0; 3],
        high: [4.0; 3],
    });
    assert_eq!(movement.at(0.0).frame, new);
    assert_eq!(movement.at(DURATION / 2.0).frame, new);
}

#[test]
fn a_movement_begun_again_part_way_starts_from_what_was_shown_then() {
    let first = movement();
    let shown_then = first.at(200.0);
    let elsewhere = picture(&[(key("isa", "a"), [5.0, 5.0, 5.0])], pose(2.0, 30.0));

    let again = first.toward(elsewhere.clone(), 200.0, DURATION);

    assert_eq!(again.at(200.0), shown_then);
    assert_eq!(again.at(200.0 + DURATION), elsewhere);
}

#[test]
fn with_reduced_motion_a_change_shows_the_new_model_at_once() {
    let movement = movement();
    let at_once = Movement::new(
        movement.from.clone(),
        movement.to.clone(),
        100.0,
        duration(true),
    );

    assert_eq!(duration(true), 0.0);
    assert!(at_once.done(100.0));
    assert_eq!(at_once.at(100.0), movement.to);
}

#[test]
fn a_movement_that_takes_no_time_shows_the_new_model_even_before_its_start() {
    let movement = movement();
    let at_once = Movement::new(movement.from.clone(), movement.to.clone(), 100.0, 0.0);

    assert!(at_once.done(99.0));
    assert_eq!(at_once.at(99.0), movement.to);
}

/// A cell's text, fully seen.
fn letter(at: [f32; 3]) -> Letter {
    Letter {
        at,
        up: [0.0, 1.0, 0.0],
        ink: [0.0; 3],
        opacity: 1.0,
    }
}

const FROM_FRONT: [i32; 3] = [0, 0, 1];
const FROM_LEFT: [i32; 3] = [-1, 0, 0];

/// The text of `cell` on the face that looks `toward` the viewer.
fn spot(cell: &Key, toward: [i32; 3]) -> Spot {
    Spot {
        cell: cell.clone(),
        toward,
    }
}

/// A slice of one cell and the same slice looked at head on, which writes
/// the cell's text.
fn slice_and_front() -> (Picture, Picture, Key) {
    let cell = key("isa", "a");
    let slice = picture(&[(cell.clone(), [0.0, 0.0, 2.0])], pose(0.5, 10.0));
    let mut front = picture(&[(cell.clone(), [0.0, 0.0, 2.0])], pose(0.0, 6.0));
    front
        .letters
        .insert(spot(&cell, FROM_FRONT), letter([0.0, 0.0, 2.0]));
    (slice, front, cell)
}

fn opacity_of(picture: &Picture, cell: &Key) -> Option<f32> {
    picture
        .letters
        .get(&spot(cell, FROM_FRONT))
        .map(|letter| letter.opacity)
}

#[test]
fn going_head_on_the_text_of_a_cell_comes_in_over_the_last_three_tenths_of_the_movement() {
    let (slice, front, cell) = slice_and_front();
    let movement = Movement::new(slice, front, 0.0, DURATION);

    let at = |share: f64| opacity_of(&movement.at(DURATION * share), &cell);
    assert_eq!(at(0.0), Some(0.0));
    assert_eq!(at(0.5), Some(0.0));
    assert_eq!(at(0.7), Some(0.0));
    assert!(at(0.85).is_some_and(|opacity| (opacity - 0.5).abs() < 1e-5));
    assert_eq!(at(1.0), Some(1.0));
}

#[test]
fn leaving_head_on_the_text_of_a_cell_goes_at_once() {
    let (slice, front, cell) = slice_and_front();
    let movement = Movement::new(front, slice, 0.0, DURATION);

    assert_eq!(opacity_of(&movement.at(0.0), &cell), None);
    assert_eq!(opacity_of(&movement.at(DURATION / 2.0), &cell), None);
    assert_eq!(opacity_of(&movement.at(DURATION), &cell), None);
}

#[test]
fn facing_the_same_slice_again_keeps_its_text_whole_all_the_way() {
    let (_, front, cell) = slice_and_front();
    let moved = Picture {
        pose: pose(0.8, 9.0),
        ..front.clone()
    };
    let movement = Movement::refacing(moved, front, 0.0, DURATION);

    for share in [0.0, 0.25, 0.5, 0.75, 1.0] {
        assert_eq!(
            opacity_of(&movement.at(DURATION * share), &cell),
            Some(1.0),
            "at {share}"
        );
    }
}

#[test]
fn a_cell_text_coming_in_with_its_moving_block_stays_on_the_block() {
    let cell = key("isa", "a");
    let whole = picture(&[(cell.clone(), [0.0, 0.0, 0.0])], pose(0.5, 10.0));
    let mut front = picture(&[(cell.clone(), [0.0, 0.0, 4.0])], pose(0.0, 6.0));
    front
        .letters
        .insert(spot(&cell, FROM_FRONT), letter([0.0, 0.0, 4.0]));
    let movement = Movement::new(whole, front, 0.0, DURATION);

    let half = movement.at(DURATION / 2.0);
    let block = block(&half, &cell).expect("drawn").at;
    let text = half.letters.get(&spot(&cell, FROM_FRONT));
    assert_eq!(text.map(|letter| letter.at), Some(block));
}

#[test]
fn a_change_of_model_during_a_refacing_brings_its_texts_in_late() {
    let (_, front, cell) = slice_and_front();
    let moved = Picture {
        pose: pose(0.8, 9.0),
        ..front.clone()
    };
    let refacing = Movement::refacing(moved, front, 0.0, DURATION);

    let (_, changed_model, _) = slice_and_front();

    let changed = refacing.toward(changed_model, 100.0, DURATION);

    assert_eq!(
        opacity_of(&changed.at(100.0 + DURATION / 2.0), &cell),
        Some(0.0)
    );
}

#[test]
fn from_one_face_to_another_the_old_faces_text_goes_at_once_and_the_new_comes_late() {
    let cell = key("isa", "a");
    let mut front = picture(&[(cell.clone(), [0.0, 0.0, 2.0])], pose(0.0, 6.0));
    front
        .letters
        .insert(spot(&cell, FROM_FRONT), letter([0.0, 0.0, 2.0]));
    let mut left = picture(&[(cell.clone(), [-2.0, 0.0, 0.0])], pose(1.5, 6.0));
    left.letters
        .insert(spot(&cell, FROM_LEFT), letter([-2.0, 0.0, 0.0]));
    let movement = Movement::new(front, left, 0.0, DURATION);

    let half = movement.at(DURATION / 2.0);
    let opacity = |toward| {
        half.letters
            .get(&spot(&cell, toward))
            .map(|letter| letter.opacity)
    };
    assert_eq!(opacity(FROM_FRONT), None, "the old face's text goes");
    assert_eq!(opacity(FROM_LEFT), Some(0.0), "the new face's text comes");
}

fn tag(id: &str) -> Tag {
    Tag {
        axis: "상품",
        id: id.to_owned(),
        toward: FROM_FRONT,
    }
}

fn heading(left: f32) -> Heading {
    Heading {
        corners: [
            [left, 0.0, 0.0],
            [left + 1.0, 0.0, 0.0],
            [left, 0.3, 0.0],
            [left + 1.0, 0.3, 0.0],
        ],
        opacity: 1.0,
    }
}

#[test]
fn a_name_moves_between_its_places_and_like_the_texts_comes_in_late_and_goes_at_once() {
    let (mut from, mut to) = (picture(&[], pose(0.0, 10.0)), picture(&[], pose(0.0, 10.0)));
    from.headings.insert(tag("kept"), heading(-4.0));
    to.headings.insert(tag("kept"), heading(-2.0));
    from.headings.insert(tag("gone"), heading(-5.0));
    to.headings.insert(tag("new"), heading(-3.0));
    let movement = Movement::new(from, to, 0.0, DURATION);

    let half = movement.at(DURATION / 2.0);
    let kept = half.headings.get(&tag("kept")).copied();
    assert_eq!(kept.map(|kept| kept.corners[0][0]), Some(-3.0));
    assert_eq!(kept.map(|kept| kept.opacity), Some(0.0));
    assert_eq!(
        half.headings.get(&tag("new")).map(|new| new.opacity),
        Some(0.0)
    );
    assert_eq!(half.headings.get(&tag("gone")), None);
    let late = movement
        .at(DURATION * 0.85)
        .headings
        .get(&tag("new"))
        .map(|new| new.opacity);
    assert!(late.is_some_and(|opacity| (opacity - 0.5).abs() < 1e-5));
}
