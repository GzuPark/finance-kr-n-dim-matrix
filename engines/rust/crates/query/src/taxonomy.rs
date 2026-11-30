use serde_json::Value;

/// The axes of the matrix, each in the order the taxonomy file lists them.
pub struct Taxonomy {
    accounts: Vec<Member>,
    products: Vec<Member>,
    metrics: Vec<Metric>,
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

pub struct Member {
    id: String,
    name: String,
}

impl Member {
    /// Reads a taxonomy member, only if it has a string `id` and `name`.
    pub(crate) fn read(value: Value) -> Option<Member> {
        Some(Member {
            id: value.get("id")?.as_str()?.to_owned(),
            name: value.get("name")?.as_str()?.to_owned(),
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
pub struct Metric {
    member: Member,
    scope: Scope,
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
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Scope {
    /// Asked per account and product.
    Combination,
    /// Asked per account, without a product.
    Account,
}
