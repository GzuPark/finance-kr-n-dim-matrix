use matrix_query::{Entry, Matrix};
use serde_json::Value;

/// One entry of a cell with what CELL_VALUE.md reads from it and its rule.
pub(crate) struct Item<'m> {
    pub(crate) situation: Option<&'m str>,
    pub(crate) value: ItemValue,
}

pub(crate) enum ItemValue {
    Unknown,
    Known,
}

impl<'m> Item<'m> {
    /// Reads the entry, and its rule through `Matrix::rule`.
    pub(crate) fn read(matrix: &'m Matrix, entry: &Entry) -> Item<'m> {
        let rule = matrix.rule(entry.rule_id());
        Item {
            situation: rule
                .and_then(|rule| rule.get("situation"))
                .and_then(Value::as_str),
            value: match entry.state() {
                "unknown" => ItemValue::Unknown,
                _ => ItemValue::Known,
            },
        }
    }
}
