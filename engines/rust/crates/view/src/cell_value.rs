use matrix_query::{CellQuery, CellResult, Matrix, QueryError};
use serde::ser::{Serialize, SerializeMap, Serializer};

use crate::footnote::sentence;
use crate::item::{Item, ItemValue};
use crate::situation::Situation;

/// The footnote of a value that comes from a rule not in force yet.
const PENDING_FOOTNOTE: &str = "시행되지 않은 안";

/// CELL_VALUE.md "결과". A blank cell has neither footnotes nor `pending`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CellValue {
    Blank,
    Shown(Shown),
}

/// A cell that shows something. `footnotes` holds each sentence once.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Shown {
    kind: Kind,
    footnotes: Vec<String>,
    pending: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Kind {
    Ineligible,
    NotApplicable,
}

impl Kind {
    fn id(self) -> &'static str {
        match self {
            Kind::Ineligible => "ineligible",
            Kind::NotApplicable => "not_applicable",
        }
    }

    fn text(self) -> &'static str {
        match self {
            Kind::Ineligible => "불가",
            Kind::NotApplicable => "—",
        }
    }
}

impl Shown {
    /// `footnoted` in listing order, after the pending footnote if any.
    fn new(kind: Kind, footnoted: Vec<String>, pending: bool) -> Shown {
        let mut footnotes: Vec<String> = Vec::new();
        let sentences = pending
            .then(|| PENDING_FOOTNOTE.to_owned())
            .into_iter()
            .chain(footnoted);
        for sentence in sentences {
            if !footnotes.contains(&sentence) {
                footnotes.push(sentence);
            }
        }
        Shown {
            kind,
            footnotes,
            pending,
        }
    }
}

/// The one value of a cell and its footnotes, CELL_VALUE.md "계산 순서".
/// `None` for a cell with live entries after step 6, which steps 7 and 8
/// (#106, #107) answer. A query the document calls 잘못된 입력 is a
/// `QueryError`; an unselectable situation cannot reach here.
pub fn cell_value(
    matrix: &Matrix,
    query: &CellQuery<'_>,
    situation: Option<Situation>,
) -> Result<Option<CellValue>, QueryError> {
    Ok(match matrix.cell(query)? {
        CellResult::Unknown { .. } => Some(CellValue::Blank),
        CellResult::Ineligible {
            eligibility_rule, ..
        } => {
            let pending = is_pending(matrix, &eligibility_rule);
            Some(CellValue::Shown(Shown::new(
                Kind::Ineligible,
                Vec::new(),
                pending,
            )))
        }
        CellResult::Resolved { entries } => {
            let items: Vec<Item<'_>> = entries
                .iter()
                .map(|entry| Item::read(matrix, entry))
                .filter(|item| in_situation(item, situation))
                .filter(|item| !matches!(item.value, ItemValue::Unknown))
                .collect();
            if items.is_empty() {
                Some(CellValue::Blank)
            } else {
                settle(&items)
            }
        }
    })
}

/// CELL_VALUE.md 계산 순서 6, for a cell with known entries. `None` when
/// live entries remain.
fn settle(items: &[Item<'_>]) -> Option<CellValue> {
    let not_applicable = |item: &&Item<'_>| matches!(item.value, ItemValue::NotApplicable);
    let mut domestic = items.iter().filter(|item| !item.is_foreign()).peekable();
    let all_domestic_not_applicable =
        domestic.peek().is_some() && domestic.all(|item| not_applicable(&item));
    let live: Vec<String> = items
        .iter()
        .filter_map(|item| match &item.value {
            ItemValue::Live(value) => Some(sentence(item, value)),
            ItemValue::Unknown | ItemValue::NotApplicable => None,
        })
        .collect();
    (all_domestic_not_applicable || live.is_empty())
        .then(|| CellValue::Shown(Shown::new(Kind::NotApplicable, live, false)))
}

/// CELL_VALUE.md 계산 순서 2. An entry of the default assumption, or of the
/// chosen situation.
fn in_situation(item: &Item<'_>, situation: Option<Situation>) -> bool {
    item.situation
        .is_none_or(|own| situation.is_some_and(|chosen| chosen.id() == own))
}

/// Whether the rule is a proposal or a passed bill, CELL_VALUE.md "정부안".
fn is_pending(matrix: &Matrix, rule_id: &str) -> bool {
    matrix
        .rule(rule_id)
        .and_then(|rule| rule.get("legal_status"))
        .and_then(serde_json::Value::as_str)
        .is_some_and(|status| matches!(status, "proposed" | "passed"))
}

impl Serialize for CellValue {
    /// The keys of the contract cases. A key that does not apply is absent.
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut map = serializer.serialize_map(None)?;
        match self {
            CellValue::Blank => {
                map.serialize_entry("kind", "blank")?;
                map.serialize_entry("text", "")?;
            }
            CellValue::Shown(shown) => {
                map.serialize_entry("kind", shown.kind.id())?;
                map.serialize_entry("text", shown.kind.text())?;
                if !shown.footnotes.is_empty() {
                    map.serialize_entry("footnotes", &shown.footnotes)?;
                }
                if shown.pending {
                    map.serialize_entry("pending", &true)?;
                }
            }
        }
        map.end()
    }
}
