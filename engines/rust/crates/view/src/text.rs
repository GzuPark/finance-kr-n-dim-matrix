use matrix_query::Decimal;

/// The places kept after the point. CELL_VALUE.md rounds at the fourth.
const PERCENT_PLACES: u32 = 3;

/// CELL_VALUE.md "비율".
pub fn percent_text(rate: Decimal) -> String {
    format!("{}%", percent_digits(rate))
}

/// The rate times 100, rounded once at the fourth place with exactly half
/// going up, with no trailing zero after the point and no bare point.
fn percent_digits(rate: Decimal) -> String {
    let units = rate.units() * 100;
    let (units, scale) = match rate.scale().checked_sub(PERCENT_PLACES) {
        Some(extra) if extra > 0 => {
            let divisor = 10u128.pow(extra);
            let rest = units % divisor;
            let up = u128::from(rest >= divisor - rest);
            (units / divisor + up, PERCENT_PLACES)
        }
        _ => (units, rate.scale()),
    };
    let digits = format!("{units:0>width$}", width = scale as usize + 1);
    let (whole, fraction) = digits.split_at(digits.len() - scale as usize);
    match fraction.trim_end_matches('0') {
        "" => whole.to_owned(),
        fraction => format!("{whole}.{fraction}"),
    }
}
