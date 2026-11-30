use serde::Deserialize;

/// The axes of the matrix, each in the order the taxonomy file lists them.
pub struct Taxonomy {
    accounts: Vec<Member>,
    products: Vec<Member>,
    metrics: Vec<Member>,
    components: Vec<Member>,
}

impl Taxonomy {
    pub(crate) fn parse(text: &str) -> Result<Taxonomy, serde_json::Error> {
        let file: TaxonomyFile = serde_json::from_str(text)?;
        let members = |list: Vec<MemberRecord>| {
            list.into_iter()
                .map(|record| Member {
                    id: record.id,
                    name: record.name,
                })
                .collect()
        };
        Ok(Taxonomy {
            accounts: members(file.accounts),
            products: members(file.products),
            metrics: members(file.metrics),
            components: members(file.components),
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

#[derive(Deserialize)]
struct TaxonomyFile {
    accounts: Vec<MemberRecord>,
    products: Vec<MemberRecord>,
    metrics: Vec<MemberRecord>,
    components: Vec<MemberRecord>,
}

#[derive(Deserialize)]
struct MemberRecord {
    id: String,
    name: String,
}
