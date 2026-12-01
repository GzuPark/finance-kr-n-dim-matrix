use std::fmt;

/// A situation a screen can offer, CELL_VALUE.md "입력". Other situations of
/// the data are not here, so a value of this type is always selectable.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[cfg_attr(
    feature = "ts",
    derive(ts_rs::TS),
    ts(rename = "SelectableSituation", rename_all = "snake_case")
)]
pub enum Situation {
    PensionOverThresholdSeparate,
}

const SELECTABLE: [Situation; 1] = [Situation::PensionOverThresholdSeparate];

impl Situation {
    /// Every situation a screen can offer, for a picker.
    pub fn selectable() -> &'static [Situation] {
        &SELECTABLE
    }

    /// The selectable situation with this ID. Any other text, a situation of
    /// the data included, is invalid input.
    pub fn parse(id: &str) -> Result<Situation, UnselectableSituation> {
        SELECTABLE
            .into_iter()
            .find(|situation| situation.id() == id)
            .ok_or_else(|| UnselectableSituation {
                situation: id.to_owned(),
            })
    }

    pub fn id(self) -> &'static str {
        match self {
            Situation::PensionOverThresholdSeparate => "pension_over_threshold_separate",
        }
    }
}

/// A `situation` a screen cannot offer, which the caller can fix.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UnselectableSituation {
    situation: String,
}

impl UnselectableSituation {
    pub fn situation(&self) -> &str {
        &self.situation
    }
}

impl fmt::Display for UnselectableSituation {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            formatter,
            "situation {} is not a selectable situation",
            serde_json::Value::String(self.situation.clone())
        )
    }
}

impl std::error::Error for UnselectableSituation {}
