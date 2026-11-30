use matrix_query::{CellQuery, CellResult, Matrix, QueryError};
use serde::ser::{Serialize, SerializeMap, Serializer};

use crate::footnote::sentence;
use crate::item::{Item, ItemValue, ShownState};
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
    text: String,
    footnotes: Vec<String>,
    pending: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Kind {
    NotApplicable,
    State(ShownState),
}

impl Kind {
    fn id(self) -> &'static str {
        match self {
            Kind::NotApplicable => "not_applicable",
            Kind::State(state) => state.id(),
        }
    }

    fn text(self) -> String {
        match self {
            Kind::NotApplicable => "—".to_owned(),
            Kind::State(state) => state.word().to_owned(),
        }
    }
}

impl CellValue {
    /// The `kind` of CELL_VALUE.md "결과".
    pub fn kind(&self) -> &'static str {
        match self {
            CellValue::Blank => "blank",
            CellValue::Shown(shown) => shown.kind.id(),
        }
    }

    /// The text the cell shows, empty when blank.
    pub fn text(&self) -> &str {
        match self {
            CellValue::Blank => "",
            CellValue::Shown(shown) => &shown.text,
        }
    }

    /// The footnote sentences in order, each once. Empty when blank.
    pub fn footnotes(&self) -> &[String] {
        match self {
            CellValue::Blank => &[],
            CellValue::Shown(shown) => &shown.footnotes,
        }
    }

    /// Whether the value comes from a rule not in force yet. Never when blank.
    pub fn pending(&self) -> bool {
        match self {
            CellValue::Blank => false,
            CellValue::Shown(shown) => shown.pending,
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
            text: kind.text(),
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
            let pending = matrix.pending(&eligibility_rule).unwrap_or(false);
            Some(CellValue::Shown(Shown::new(
                Kind::State(ShownState::Ineligible),
                Vec::new(),
                pending,
            )))
        }
        CellResult::Resolved { entries } => {
            let mut items: Vec<Item<'_>> = entries
                .iter()
                .map(|entry| Item::read(matrix, entry))
                .filter(|item| in_situation(item, situation))
                .collect();
            let pending = items.iter().all(|item| item.pending);
            if !pending {
                items.retain(|item| !item.pending);
            }
            replace_defaults(&mut items);
            items.retain(|item| !matches!(item.value, ItemValue::Unknown));
            if items.is_empty() {
                Some(CellValue::Blank)
            } else {
                settle(&items, pending)
            }
        }
    })
}

/// CELL_VALUE.md 계산 순서 6, for a cell with known entries, `pending` when
/// they are all proposals. `None` when live entries remain.
fn settle(items: &[Item<'_>], pending: bool) -> Option<CellValue> {
    let mut domestic = items.iter().filter(|item| !item.is_foreign()).peekable();
    let all_domestic_not_applicable = domestic.peek().is_some()
        && domestic.all(|item| matches!(item.value, ItemValue::NotApplicable));
    let live: Vec<String> = items
        .iter()
        .filter_map(|item| match &item.value {
            ItemValue::Live(value) => Some(sentence(item, value)),
            ItemValue::Unknown | ItemValue::NotApplicable => None,
        })
        .collect();
    (all_domestic_not_applicable || live.is_empty())
        .then(|| CellValue::Shown(Shown::new(Kind::NotApplicable, live, pending)))
}

/// CELL_VALUE.md 계산 순서 4. Each situation entry removes the default
/// entries of its component and rate base, whatever their conditions.
fn replace_defaults(items: &mut Vec<Item<'_>>) {
    let replaced: Vec<_> = items
        .iter()
        .filter(|item| item.situation.is_some())
        .filter_map(|item| Some((item.component_id(), item.rate_base()?)))
        .collect();
    items.retain(|item| {
        item.situation.is_some()
            || item
                .rate_base()
                .is_none_or(|base| !replaced.contains(&(item.component_id(), base)))
    });
}

/// CELL_VALUE.md 계산 순서 2. An entry of the default assumption, or of the
/// chosen situation.
fn in_situation(item: &Item<'_>, situation: Option<Situation>) -> bool {
    item.situation
        .is_none_or(|own| situation.is_some_and(|chosen| chosen.id() == own))
}

impl Serialize for CellValue {
    /// The keys of the contract cases. A key that does not apply is absent.
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut map = serializer.serialize_map(None)?;
        map.serialize_entry("kind", self.kind())?;
        map.serialize_entry("text", self.text())?;
        if !self.footnotes().is_empty() {
            map.serialize_entry("footnotes", self.footnotes())?;
        }
        if self.pending() {
            map.serialize_entry("pending", &true)?;
        }
        map.end()
    }
}
