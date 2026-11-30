use crate::item::{Item, Live};
use crate::text::{amount_text, duration_text, percent_text};

/// CELL_VALUE.md "각주": `[세목의 이름 ]<값>[ (<조건>, <조건>)]`.
pub(crate) fn sentence(item: &Item<'_>, value: &Live<'_>) -> String {
    let name = item
        .component
        .map(|component| format!("{} ", component.name()))
        .unwrap_or_default();
    let conditions = item
        .conditions
        .map(|conditions| format!(" ({})", conditions.join(", ")))
        .unwrap_or_default();
    format!("{name}{}{conditions}", value_text(value))
}

fn value_text(value: &Live<'_>) -> String {
    match value {
        Live::State(state) => state.word().to_owned(),
        Live::Rate { rate, base } => format!("{} {}", base.word(), percent_text(*rate)),
        Live::Amount(amount) => amount_text(*amount),
        Live::Duration(years) => duration_text(*years),
        Live::Text(text) => (*text).to_owned(),
    }
}
