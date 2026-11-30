use serde_json::Value;

/// A rule as a query reads it, next to the rule as recorded.
pub(crate) struct Rule {
    pub(crate) id: String,
    pub(crate) accounts: Vec<String>,
    pub(crate) products: Option<Vec<String>>,
    pub(crate) metric: String,
    /// Only a string component is kept. A rule whose `component` is another
    /// value never reaches a query, because merging reports it as unknown.
    pub(crate) component: Option<String>,
    pub(crate) outcome: Outcome,
    pub(crate) conditions: Option<Vec<String>>,
    /// `YYYY-MM-DD`, so text order is date order.
    pub(crate) effective_from: String,
    pub(crate) effective_to: Option<String>,
    pub(crate) pending: bool,
    pub(crate) unverified: bool,
    pub(crate) recorded: Value,
}

/// What a rule says about its cell. A `value` state always carries its value.
pub(crate) enum Outcome {
    Value(Value),
    State(String),
}

impl Outcome {
    pub(crate) fn state(&self) -> &str {
        match self {
            Outcome::Value(_) => "value",
            Outcome::State(state) => state,
        }
    }

    pub(crate) fn value(&self) -> Option<&Value> {
        match self {
            Outcome::Value(value) => Some(value),
            Outcome::State(_) => None,
        }
    }
}

impl Rule {
    /// The text of a rate value, or `""` for a rate value without one, so a
    /// rate never goes unchecked. `None` for any other value or a state.
    pub(crate) fn rate_text(&self) -> Option<&str> {
        let value = self.outcome.value()?;
        (value.get("type")?.as_str()? == "rate").then(|| {
            value
                .get("rate")
                .and_then(Value::as_str)
                .unwrap_or_default()
        })
    }

    /// Reads a recorded rule, only if every field a query reads has its type.
    pub(crate) fn read(recorded: Value) -> Option<Rule> {
        let state = text(&recorded, "state")?;
        let outcome = if state == "value" {
            Outcome::Value(
                recorded
                    .get("value")
                    .filter(|value| !value.is_null())?
                    .clone(),
            )
        } else {
            Outcome::State(state)
        };
        Some(Rule {
            id: text(&recorded, "id")?,
            accounts: texts(recorded.get("accounts")?)?,
            products: optional(&recorded, "products", texts)?,
            metric: text(&recorded, "metric")?,
            component: recorded
                .get("component")
                .and_then(Value::as_str)
                .map(str::to_owned),
            outcome,
            conditions: optional(&recorded, "conditions", texts)?,
            effective_from: text(&recorded, "effective_from")?,
            effective_to: match recorded.get("effective_to") {
                None | Some(Value::Null) => None,
                Some(Value::String(end)) => Some(end.clone()),
                Some(_) => return None,
            },
            pending: is_pending(&text(&recorded, "legal_status")?),
            unverified: text(&recorded, "review_status")? == "unverified",
            recorded,
        })
    }
}

/// A proposal or a passed bill that is not yet law. The one place that
/// decides it, for both selecting and listing.
fn is_pending(legal_status: &str) -> bool {
    matches!(legal_status, "proposed" | "passed")
}

fn text(value: &Value, key: &str) -> Option<String> {
    value.get(key)?.as_str().map(str::to_owned)
}

fn texts(list: &Value) -> Option<Vec<String>> {
    list.as_array()?
        .iter()
        .map(|item| item.as_str().map(str::to_owned))
        .collect()
}

/// `Some(None)` when the key is absent, `None` when it is present but unreadable.
fn optional<T>(value: &Value, key: &str, read: fn(&Value) -> Option<T>) -> Option<Option<T>> {
    match value.get(key) {
        None => Some(None),
        Some(field) => read(field).map(Some),
    }
}
