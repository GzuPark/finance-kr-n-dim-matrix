#[derive(serde::Deserialize)]
pub struct Metadata {
    pub packages: Vec<Package>,
    pub workspace_members: Vec<String>,
}

#[derive(serde::Deserialize)]
pub struct Package {
    pub id: String,
    pub name: String,
}

struct CrateRule {
    name: &'static str,
}

const TABLE: &[CrateRule] = &[
    CrateRule {
        name: "matrix-query",
    },
    CrateRule {
        name: "matrix-view",
    },
    CrateRule {
        name: "matrix-engine",
    },
    CrateRule {
        name: "matrix-render",
    },
    CrateRule {
        name: "matrix-wasm",
    },
    CrateRule {
        name: "matrix-architecture",
    },
];

#[derive(Debug, PartialEq)]
pub enum Violation {
    UnlistedCrate(String),
}

pub fn crate_violations(metadata: &Metadata) -> Vec<Violation> {
    metadata
        .packages
        .iter()
        .filter(|package| metadata.workspace_members.contains(&package.id))
        .filter(|package| !TABLE.iter().any(|rule| rule.name == package.name))
        .map(|package| Violation::UnlistedCrate(package.name.clone()))
        .collect()
}
