use std::cmp::Ordering;

/// The most places after the point a rate may have.
const MAX_RATE_SCALE: u32 = 15;

/// The most the rates of one cell may add up to, in whole units. With
/// `MAX_RATE_SCALE` it keeps every step of CELL_VALUE.md within `u128`.
const MAX_CELL_RATE_SUM: u128 = 1000;

/// A non-negative decimal held exactly as `units` times 10 to the power of
/// minus `scale`.
#[derive(Debug, Clone, Copy)]
pub struct Decimal {
    units: u128,
    scale: u32,
}

impl Decimal {
    /// Reads a rate as `schemas/rules.schema.json` writes it: digits with no
    /// leading zero, and at most a fraction that does not end in zero.
    pub fn parse(text: &str) -> Option<Decimal> {
        let (whole, fraction) = match text.split_once('.') {
            Some((whole, fraction)) => (whole, Some(fraction)),
            None => (text, None),
        };
        let digits =
            |part: &str| !part.is_empty() && part.bytes().all(|byte| byte.is_ascii_digit());
        let whole_fits = digits(whole) && (whole == "0" || !whole.starts_with('0'));
        let fraction_fits = fraction.is_none_or(|part| digits(part) && !part.ends_with('0'));
        if !whole_fits || !fraction_fits {
            return None;
        }
        let fraction = fraction.unwrap_or_default();
        let mut units: u128 = 0;
        for byte in whole.bytes().chain(fraction.bytes()) {
            units = units
                .checked_mul(10)?
                .checked_add(u128::from(byte - b'0'))?;
        }
        Some(Decimal {
            units,
            scale: u32::try_from(fraction.len()).ok()?,
        })
    }

    /// A rate of a rule, only if the engine can compute with it exactly.
    pub(crate) fn rate(text: &str) -> Option<Decimal> {
        Decimal::parse(text).filter(|rate| rate.scale <= MAX_RATE_SCALE)
    }

    /// The value times 10 to the power of `scale`.
    pub fn units(self) -> u128 {
        self.units
    }

    /// The places after the point the value is held with.
    pub fn scale(self) -> u32 {
        self.scale
    }

    /// The exact sum, held with the places of the finer of the two. `None`
    /// when it does not fit in `u128`; data that `Matrix::new` accepts never
    /// gets there by the steps of CELL_VALUE.md.
    pub fn checked_add(self, other: Decimal) -> Option<Decimal> {
        let scale = self.scale.max(other.scale);
        Some(Decimal {
            units: self.at(scale)?.checked_add(other.at(scale)?)?,
            scale,
        })
    }

    /// The exact product, held with the places of both together. `None` as
    /// for `checked_add`.
    pub fn checked_mul(self, other: Decimal) -> Option<Decimal> {
        Some(Decimal {
            units: self.units.checked_mul(other.units)?,
            scale: self.scale.checked_add(other.scale)?,
        })
    }

    /// The units and scale with no trailing zero after the point, which no
    /// two different values share.
    fn shortest(self) -> (u128, u32) {
        let (mut units, mut scale) = (self.units, self.scale);
        while scale > 0 && units % 10 == 0 {
            units /= 10;
            scale -= 1;
        }
        (units, scale)
    }

    /// The whole part without leading zeros and the fraction without
    /// trailing zeros, as digits.
    fn digits(self) -> (String, String) {
        let (units, scale) = self.shortest();
        let scale = scale as usize;
        let digits = format!("{units:0>width$}", width = scale + 1);
        let (whole, fraction) = digits.split_at(digits.len() - scale);
        (
            whole.trim_start_matches('0').to_owned(),
            fraction.to_owned(),
        )
    }

    /// The units when held with `scale` places, which is at least `self.scale`.
    fn at(self, scale: u32) -> Option<u128> {
        self.units
            .checked_mul(10u128.checked_pow(scale.checked_sub(self.scale)?)?)
    }
}

/// The rates of one cell added up, only to tell whether they stay within
/// `MAX_CELL_RATE_SUM`. Each rate must come from `Decimal::rate`.
#[derive(Default)]
pub(crate) struct RateSum(u128);

impl RateSum {
    /// Saturates instead of overflowing, since any sum past `u128` is past the limit too.
    pub(crate) fn include(&mut self, rate: Decimal) {
        let units = rate
            .units
            .saturating_mul(10u128.pow(MAX_RATE_SCALE.saturating_sub(rate.scale)));
        self.0 = self.0.saturating_add(units);
    }

    pub(crate) fn within_limit(&self) -> bool {
        self.0 <= MAX_CELL_RATE_SUM * 10u128.pow(MAX_RATE_SCALE)
    }
}

/// Equal when the values are equal, however many places each is held with.
impl PartialEq for Decimal {
    fn eq(&self, other: &Decimal) -> bool {
        self.shortest() == other.shortest()
    }
}

impl Eq for Decimal {}

/// Ordered by value. Held with the finer places when both fit in `u128`;
/// otherwise the digits are compared as text, so no pair overflows.
impl Ord for Decimal {
    fn cmp(&self, other: &Decimal) -> Ordering {
        let scale = self.scale.max(other.scale);
        if let (Some(units), Some(other_units)) = (self.at(scale), other.at(scale)) {
            return units.cmp(&other_units);
        }
        let (whole, fraction) = self.digits();
        let (other_whole, other_fraction) = other.digits();
        whole
            .len()
            .cmp(&other_whole.len())
            .then_with(|| whole.cmp(&other_whole))
            .then_with(|| fraction.cmp(&other_fraction))
    }
}

impl PartialOrd for Decimal {
    fn partial_cmp(&self, other: &Decimal) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}
