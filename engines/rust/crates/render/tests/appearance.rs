use matrix_render::appearance::{Appearance, Background, Theme};

#[test]
fn the_default_look_is_the_dark_theme_on_a_transparent_background() {
    assert_eq!(
        Appearance::default(),
        Appearance {
            theme: Theme::Dark,
            background: Background::Transparent,
        }
    );
}

#[test]
fn each_theme_and_background_is_read_from_its_name() {
    assert_eq!(Theme::parse("dark"), Some(Theme::Dark));
    assert_eq!(Theme::parse("light"), Some(Theme::Light));
    assert_eq!(
        Background::parse("transparent"),
        Some(Background::Transparent)
    );
    assert_eq!(Background::parse("filled"), Some(Background::Filled));
}

#[test]
fn a_name_that_is_not_one_of_them_is_no_theme_or_background() {
    for name in ["Dark", "black", "", "filled"] {
        assert_eq!(Theme::parse(name), None, "{name}");
    }
    for name in ["Filled", "opaque", "", "dark", "#ffffff"] {
        assert_eq!(Background::parse(name), None, "{name}");
    }
}
