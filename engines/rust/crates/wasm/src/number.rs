use serde_json::Value;

/// The largest integer a JS number holds exactly, `Number.MAX_SAFE_INTEGER`.
const MAX_SAFE_INTEGER: u64 = (1 << 53) - 1;

/// A rule whose value holds a number JS cannot hold exactly. The result
/// gives the value to JS as a number, so such a rule could only be answered
/// wrong or not at all.
pub(crate) struct UnsupportedNumber {
    /// The label the caller gave the rule file.
    pub(crate) label: String,
    pub(crate) rule: String,
}

/// The rules of `rules`, in file order and then rule order, whose `value`
/// holds such a number. A file or rule that cannot be read is left to the
/// merge, which reports it.
pub(crate) fn unsupported_numbers(rules: &[(String, String)]) -> Vec<UnsupportedNumber> {
    let mut found = Vec::new();
    for (label, text) in rules {
        let Ok(file) = serde_json::from_str::<Value>(text) else {
            continue;
        };
        let listed = file.get("rules").and_then(Value::as_array);
        for rule in listed.into_iter().flatten() {
            let id = rule.get("id").and_then(Value::as_str);
            let value = rule.get("value");
            if let (Some(id), Some(value)) = (id, value)
                && holds_unsafe_number(value)
            {
                found.push(UnsupportedNumber {
                    label: label.clone(),
                    rule: id.to_owned(),
                });
            }
        }
    }
    found
}

fn holds_unsafe_number(value: &Value) -> bool {
    match value {
        Value::Number(number) => {
            let safe_unsigned = number.as_u64().map(|whole| whole <= MAX_SAFE_INTEGER);
            let safe_signed = number
                .as_i64()
                .map(|whole| whole.unsigned_abs() <= MAX_SAFE_INTEGER);
            // An integer past `u64` is read as a float and has already lost digits.
            let safe_float = number
                .as_f64()
                .map(|float| float.abs() <= 9_007_199_254_740_991.0);
            !safe_unsigned
                .or(safe_signed)
                .or(safe_float)
                .unwrap_or(false)
        }
        Value::Array(items) => items.iter().any(holds_unsafe_number),
        Value::Object(fields) => fields.values().any(holds_unsafe_number),
        Value::Null | Value::Bool(_) | Value::String(_) => false,
    }
}
