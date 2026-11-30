use serde_json::Value;

/// The axes of the matrix, each in the order the taxonomy file lists them.
pub struct Taxonomy {
    accounts: Vec<Member>,
    products: Vec<Member>,
    metrics: Vec<Member>,
    components: Vec<Member>,
}

impl Taxonomy {
    pub(crate) fn from_lists(lists: [Vec<Member>; 4]) -> Taxonomy {
        let [accounts, products, metrics, components] = lists;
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

    pub fn metrics(&self) -> &[Member] {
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
