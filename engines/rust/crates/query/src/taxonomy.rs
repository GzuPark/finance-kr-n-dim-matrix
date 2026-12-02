use serde::{Serialize, Serializer};
use serde_json::Value;

/// The axes of the matrix, each in the order the taxonomy file lists them.
/// Each member serializes as its file records it, every key kept, as the
/// TypeScript engine gives it; `matrix-wasm` declares those shapes.
#[derive(Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct Taxonomy {
    #[cfg_attr(feature = "ts", ts(type = "Array<Account>"))]
    accounts: Vec<Member>,
    #[cfg_attr(feature = "ts", ts(type = "Array<Product>"))]
    products: Vec<Member>,
    #[cfg_attr(feature = "ts", ts(type = "Array<Metric>"))]
    metrics: Vec<Metric>,
    #[cfg_attr(feature = "ts", ts(type = "Array<Member>"))]
    components: Vec<Member>,
}

impl Taxonomy {
    pub(crate) fn new(
        accounts: Vec<Member>,
        products: Vec<Member>,
        metrics: Vec<Metric>,
        components: Vec<Member>,
    ) -> Taxonomy {
        Taxonomy {
            accounts,
            products,
            metrics,
            components,
        }
    }

    pub fn accounts(&self) -> &[Member] {
        &self.accounts
    }

    pub fn products(&self) -> &[Member] {
        &self.products
    }

    pub fn metrics(&self) -> &[Metric] {
        &self.metrics
    }

    pub fn components(&self) -> &[Member] {
        &self.components
    }
}

/// A member of an axis: what the engine reads of it, and the record as
/// the file has it, which is what it serializes to.
pub struct Member {
    id: String,
    name: String,
    record: Value,
}

impl Serialize for Member {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        self.record.serialize(serializer)
    }
}

impl Member {
    /// Reads a taxonomy member, only if it has a string `id` and `name`.
    pub(crate) fn read(value: Value) -> Option<Member> {
        Some(Member {
            id: value.get("id")?.as_str()?.to_owned(),
            name: value.get("name")?.as_str()?.to_owned(),
            record: value,
        })
    }

    pub fn id(&self) -> &str {
        &self.id
    }

    pub fn name(&self) -> &str {
        &self.name
    }
}

/// A metric, which is asked either per account or per account and product.
/// It serializes as its file records it, `scope` among the keys.
pub struct Metric {
    member: Member,
    scope: Scope,
}

impl Serialize for Metric {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        self.member.serialize(serializer)
    }
}

impl Metric {
    /// Reads a metric, only if it is a member with a `scope` the engine knows.
    pub(crate) fn read(value: Value) -> Option<Metric> {
        let scope = match value.get("scope")?.as_str()? {
            "combination" => Scope::Combination,
            "account" => Scope::Account,
            _ => return None,
        };
        Some(Metric {
            member: Member::read(value)?,
            scope,
        })
    }

    pub fn id(&self) -> &str {
        self.member.id()
    }

    pub fn name(&self) -> &str {
        self.member.name()
    }

    pub fn scope(&self) -> Scope {
        self.scope
    }
}

/// Whether a query of the metric names a product.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "snake_case")]
pub enum Scope {
    /// Asked per account and product.
    Combination,
    /// Asked per account, without a product.
    Account,
}
