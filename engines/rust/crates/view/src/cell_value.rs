use matrix_query::{CellQuery, CellResult, Decimal, Matrix, QueryError};
use serde::ser::{Serialize, SerializeMap, Serializer};

use crate::footnote::sentence;
use crate::item::{Item, ItemValue, Live, ShownState};
use crate::situation::Situation;
use crate::text::{amount_text, duration_text, percent_range_text};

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
    Amount(u64),
    Duration(u64),
    Requirement,
    /// A percent from `low` to `high`, one value when their texts agree.
    Rate {
        low: Decimal,
        high: Decimal,
    },
}

impl Kind {
    /// What a cell shows for this value, CELL_VALUE.md 계산 순서 8.
    fn of(value: &Live<'_>) -> Kind {
        match value {
            Live::State(state) => Kind::State(*state),
            Live::Amount(amount) => Kind::Amount(*amount),
            Live::Duration(years) => Kind::Duration(*years),
            Live::Text(_) => Kind::Requirement,
            Live::Rate { rate, .. } => Kind::Rate {
                low: *rate,
                high: *rate,
            },
        }
    }

    fn id(self) -> &'static str {
        match self {
            Kind::NotApplicable => "not_applicable",
            Kind::State(state) => state.id(),
            Kind::Amount(_) => "amount",
            Kind::Duration(_) => "duration",
            Kind::Requirement => "requirement",
            Kind::Rate { .. } => "rate",
        }
    }

    fn text(self) -> String {
        match self {
            Kind::NotApplicable => "—".to_owned(),
            Kind::State(state) => state.word().to_owned(),
            Kind::Amount(amount) => amount_text(amount),
            Kind::Duration(years) => duration_text(years),
            Kind::Requirement => "요건 있음".to_owned(),
            Kind::Rate { low, high } => percent_range_text(low, high),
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
/// `None` for a cell that shows a rate, which steps 7 and 8-3 (#107)
/// answer. A query the document calls 잘못된 입력 is a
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

/// CELL_VALUE.md 계산 순서 6 and 8, for a cell with known entries,
/// `pending` when they are all proposals. `None` for a cell that steps 7 and
/// 8-3 answer (#107).
fn settle(items: &[Item<'_>], pending: bool) -> Option<CellValue> {
    let alive: Vec<(&Item<'_>, &Live<'_>)> = items
        .iter()
        .filter_map(|item| match &item.value {
            ItemValue::Live(value) => Some((item, value)),
            ItemValue::Unknown | ItemValue::NotApplicable => None,
        })
        .collect();
    let mut domestic = items.iter().filter(|item| !item.is_foreign()).peekable();
    let all_domestic_not_applicable = domestic.peek().is_some()
        && domestic.all(|item| matches!(item.value, ItemValue::NotApplicable));
    if all_domestic_not_applicable || alive.is_empty() {
        let footnoted = alive
            .iter()
            .map(|(item, value)| sentence(item, value))
            .collect();
        return Some(CellValue::Shown(Shown::new(
            Kind::NotApplicable,
            footnoted,
            pending,
        )));
    }
    let sums_rates = alive.iter().any(|(item, value)| {
        !item.is_foreign() && matches!(value, Live::Rate { base, .. } if base.multiplies_amount())
    });
    if sums_rates {
        return None;
    }
    let foreign_only = alive.iter().all(|(item, _)| item.is_foreign());
    let candidates: Vec<&Live<'_>> = alive
        .iter()
        .filter(|(item, _)| foreign_only || !item.is_foreign())
        .map(|(_, value)| *value)
        .collect();
    let shown = choose(&candidates)?;
    // CELL_VALUE.md 8-3: only the footnote tells what a rate is of.
    let footnotes_shown = matches!(shown, Live::Rate { .. });
    let counted = |item: &Item<'_>, value: &Live<'_>| match (shown, value) {
        (Live::State(shown), Live::State(other)) => shown == other && !item.is_foreign(),
        _ => std::ptr::eq(shown, value),
    };
    let footnoted = alive
        .iter()
        .filter(|(item, value)| foreign_only || footnotes_shown || !counted(item, value))
        .map(|(item, value)| sentence(item, value))
        .collect();
    Some(CellValue::Shown(Shown::new(
        Kind::of(shown),
        footnoted,
        pending,
    )))
}

/// CELL_VALUE.md 계산 순서 8: the first state, else the first amount,
/// duration, or sentence, else the first rate. `None` only when empty.
fn choose<'a, 'm>(candidates: &[&'a Live<'m>]) -> Option<&'a Live<'m>> {
    let first =
        |wanted: fn(&Live<'_>) -> bool| candidates.iter().copied().find(|value| wanted(value));
    first(|value| matches!(value, Live::State(_)))
        .or_else(|| first(|value| !matches!(value, Live::Rate { .. })))
        .or_else(|| first(|_| true))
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
