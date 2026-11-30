use serde::Deserialize;

/// The axes of the matrix, each in the order the taxonomy file lists them.
#[derive(Deserialize)]
pub struct Taxonomy {
    accounts: Vec<Member>,
    products: Vec<Member>,
    metrics: Vec<Member>,
    components: Vec<Member>,
}

impl Taxonomy {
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

#[derive(Deserialize)]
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
