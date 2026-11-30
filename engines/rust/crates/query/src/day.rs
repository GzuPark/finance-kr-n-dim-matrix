use crate::error::{DateKey, QueryProblem};

/// A real calendar day written `YYYY-MM-DD`. Only `Day::parse` makes one, so
/// a query never selects by a date that is not a day.
#[derive(Clone, Copy)]
pub(crate) struct Day<'a>(&'a str);

impl<'a> Day<'a> {
    pub(crate) fn parse(text: &'a str) -> Option<Day<'a>> {
        let number = |range: std::ops::Range<usize>| -> Option<u32> {
            let part = text.get(range)?;
            part.bytes()
                .all(|byte| byte.is_ascii_digit())
                .then(|| part.parse().ok())?
        };
        let dash = |at: usize| text.get(at..=at) == Some("-");
        if text.len() != 10 || !dash(4) || !dash(7) {
            return None;
        }
        let (year, month, day) = (number(0..4)?, number(5..7)?, number(8..10)?);
        (1..=days_in(year, month)?)
            .contains(&day)
            .then_some(Day(text))
    }

    /// The day, or `None` after reporting the text given under `key`.
    pub(crate) fn check(
        key: DateKey,
        text: &'a str,
        problems: &mut Vec<QueryProblem>,
    ) -> Option<Day<'a>> {
        let day = Day::parse(text);
        if day.is_none() {
            problems.push(QueryProblem::InvalidDate {
                key,
                date: text.to_owned(),
            });
        }
        day
    }

    /// `YYYY-MM-DD`, so text order is date order.
    pub(crate) fn as_str(self) -> &'a str {
        self.0
    }
}

fn days_in(year: u32, month: u32) -> Option<u32> {
    let leap = year.is_multiple_of(4) && (!year.is_multiple_of(100) || year.is_multiple_of(400));
    match month {
        2 if leap => Some(29),
        2 => Some(28),
        4 | 6 | 9 | 11 => Some(30),
        1..=12 => Some(31),
        _ => None,
    }
}
