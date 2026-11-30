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
    /// lists, whose members were checked to have a string `id` and `name`.
    pub(crate) fn from_lists(lists: [Vec<Value>; 4]) -> Taxonomy {
        let [accounts, products, metrics, components] = lists.map(members);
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
    pub fn id(&self) -> &str {
        &self.id
    }

    pub fn name(&self) -> &str {
        &self.name
    }
}

fn members(list: Vec<Value>) -> Vec<Member> {
    let text = |item: &Value, field: &str| {
        item.get(field)
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_owned()
    };
    list.iter()
        .map(|item| Member {
            id: text(item, "id"),
            name: text(item, "name"),
        })
        .collect()
}
