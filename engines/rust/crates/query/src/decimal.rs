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
}

/// Equal when the values are equal, however many places each is held with.
impl PartialEq for Decimal {
    fn eq(&self, other: &Decimal) -> bool {
        let (fine, coarse) = if self.scale >= other.scale {
            (self, other)
        } else {
            (other, self)
        };
        10u128
            .checked_pow(fine.scale - coarse.scale)
            .and_then(|factor| coarse.units.checked_mul(factor))
            == Some(fine.units)
    }
}

impl Eq for Decimal {}
