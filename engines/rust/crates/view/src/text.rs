use matrix_query::Decimal;

/// The places kept after the point. CELL_VALUE.md rounds at the fourth.
const PERCENT_PLACES: u32 = 3;

/// CELL_VALUE.md "비율".
pub fn percent_text(rate: Decimal) -> String {
    format!("{}%", percent_digits(rate))
}

/// CELL_VALUE.md "비율", 범위. The rounded ends are compared, so ends that
/// differ only below the fourth place read as one value.
pub fn percent_range_text(low: Decimal, high: Decimal) -> String {
    let (from, to) = (percent_digits(low), percent_digits(high));
    if from == to {
        format!("{from}%")
    } else {
        format!("{from}~{to}%")
    }
}

/// The rate times 100, rounded once at the fourth place with exactly half
/// going up, with no trailing zero after the point and no bare point. The
/// rate is rounded at its own sixth place and the point moved by text, so no
/// decimal overflows.
fn percent_digits(rate: Decimal) -> String {
    let keep = PERCENT_PLACES + 2;
    let (units, scale) = match rate.scale().checked_sub(keep) {
        Some(extra) if extra > 0 => (rounded(rate.units(), extra), keep),
        _ => (rate.units(), rate.scale()),
    };
    let digits = format!("{units:0>width$}", width = scale as usize + 1);
    let (whole, fraction) = digits.split_at(digits.len() - scale as usize);
    let fraction = format!("{fraction:0<2}");
    let (moved, fraction) = fraction.split_at(2);
    let whole = format!("{whole}{moved}");
    let whole = match whole.trim_start_matches('0') {
        "" => "0",
        trimmed => trimmed,
    };
    match fraction.trim_end_matches('0') {
        "" => whole.to_owned(),
        fraction => format!("{whole}.{fraction}"),
    }
}

/// `units` with its last `places` digits rounded away, exactly half going up.
/// A divisor past `u128` is more than twice any units, so they round to zero.
fn rounded(units: u128, places: u32) -> u128 {
    let Some(divisor) = 10u128.checked_pow(places) else {
        return 0;
    };
    let rest = units % divisor;
    units / divisor + u128::from(rest >= divisor - rest)
}

/// The units an amount is written in, largest first. CELL_VALUE.md "금액".
const AMOUNT_UNITS: [(u64, &str); 2] = [(100_000_000, "억원"), (10_000, "만원")];

/// CELL_VALUE.md "금액".
pub fn amount_text(amount: u64) -> String {
    if amount == 0 {
        return "0원".to_owned();
    }
    let (count, word) = AMOUNT_UNITS
        .into_iter()
        .find(|(size, _)| amount.is_multiple_of(*size))
        .map_or((amount, "원"), |(size, word)| (amount / size, word));
    format!("{}{word}", with_commas(count))
}

/// CELL_VALUE.md "기간".
pub fn duration_text(years: u64) -> String {
    format!("{years}년")
}

fn with_commas(count: u64) -> String {
    let digits = count.to_string();
    let mut text = String::new();
    for (index, digit) in digits.chars().enumerate() {
        if index > 0 && (digits.len() - index).is_multiple_of(3) {
            text.push(',');
        }
        text.push(digit);
    }
    text
}
