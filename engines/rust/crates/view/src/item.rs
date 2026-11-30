use matrix_query::{Entry, Matrix};
use serde_json::Value;

/// One entry of a cell with what CELL_VALUE.md reads from it and its rule.
pub(crate) struct Item<'m> {
    pub(crate) component: Option<&'m str>,
    pub(crate) situation: Option<&'m str>,
    pub(crate) value: ItemValue,
}

pub(crate) enum ItemValue {
    Unknown,
    NotApplicable,
    Live,
}

/// Components of foreign taxes, CELL_VALUE.md 계산 순서 6. Their entries
/// never take part in a cell's value.
const FOREIGN_COMPONENTS: [&str; 2] = ["foreign_withholding_tax", "foreign_tax_credit"];

impl<'m> Item<'m> {
    /// Reads the entry, and its rule through `Matrix::rule`.
    pub(crate) fn read(matrix: &'m Matrix, entry: &'m Entry) -> Item<'m> {
        let rule = matrix.rule(entry.rule_id());
        Item {
            component: entry.component(),
            situation: rule
                .and_then(|rule| rule.get("situation"))
                .and_then(Value::as_str),
            value: match entry.state() {
                "unknown" => ItemValue::Unknown,
                "not_applicable" => ItemValue::NotApplicable,
                _ => ItemValue::Live,
            },
        }
    }

    pub(crate) fn is_foreign(&self) -> bool {
        self.component
            .is_some_and(|component| FOREIGN_COMPONENTS.contains(&component))
    }
}
