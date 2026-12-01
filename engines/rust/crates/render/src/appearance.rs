/// How the cube looks on the page it is put in. RUST_ENGINE.md "렌더러"
/// "테마와 배경".
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Appearance {
    pub theme: Theme,
    pub background: Background,
}

/// The colours of the text and lines, and of a filled background.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(rename_all = "lowercase"))]
pub enum Theme {
    #[default]
    Dark,
    Light,
}

/// What is behind the blocks. `Transparent` lets the page behind the
/// canvas show through, so the page picks the colour; a colour of the
/// caller's own is not taken.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS), ts(rename_all = "lowercase"))]
pub enum Background {
    #[default]
    Transparent,
    Filled,
}

impl Theme {
    /// The theme named `name` as JS writes it, if there is one.
    pub fn parse(name: &str) -> Option<Theme> {
        match name {
            "dark" => Some(Theme::Dark),
            "light" => Some(Theme::Light),
            _ => None,
        }
    }
}

impl Background {
    /// The background named `name` as JS writes it, if there is one.
    pub fn parse(name: &str) -> Option<Background> {
        match name {
            "transparent" => Some(Background::Transparent),
            "filled" => Some(Background::Filled),
            _ => None,
        }
    }
}
