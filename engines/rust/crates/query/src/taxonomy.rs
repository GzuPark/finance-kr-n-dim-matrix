use serde_json::Value;

/// The axes of the matrix, each in the order the taxonomy file lists them.
pub struct Taxonomy {
    accounts: Vec<Member>,
    products: Vec<Member>,
    metrics: Vec<Member>,
    components: Vec<Member>,
}

impl Taxonomy {
    /// Builds the axes from the accounts, products, metrics and components
    /// lists. `None` when a member has no string `id` or `name`.
    pub(crate) fn from_lists(lists: [Vec<Value>; 4]) -> Option<Taxonomy> {
        let [accounts, products, metrics, components] = lists.map(members);
        Some(Taxonomy {
            accounts: accounts?,
            products: products?,
            metrics: metrics?,
            components: components?,
        })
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
    pub fn id(&self) -> &str {
        &self.id
    }

    pub fn name(&self) -> &str {
        &self.name
    }
}

fn members(list: Vec<Value>) -> Option<Vec<Member>> {
    list.iter()
        .map(|item| {
            Some(Member {
                id: item.get("id")?.as_str()?.to_owned(),
                name: item.get("name")?.as_str()?.to_owned(),
            })
        })
        .collect()
}
