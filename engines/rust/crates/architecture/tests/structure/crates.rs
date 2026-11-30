use std::collections::HashMap;

#[derive(serde::Deserialize)]
pub struct Metadata {
    pub packages: Vec<Package>,
    pub workspace_members: Vec<String>,
    pub resolve: Resolve,
}

#[derive(serde::Deserialize)]
pub struct Package {
    pub id: String,
    pub name: String,
}

#[derive(serde::Deserialize)]
pub struct Resolve {
    pub nodes: Vec<Node>,
}

#[derive(serde::Deserialize)]
pub struct Node {
    pub id: String,
    pub deps: Vec<NodeDep>,
}

#[derive(serde::Deserialize)]
pub struct NodeDep {
    pub pkg: String,
}

struct CrateRule {
    name: &'static str,
    may_depend_on: &'static [&'static str],
}

const TABLE: &[CrateRule] = &[
    CrateRule {
        name: "matrix-query",
        may_depend_on: &[],
    },
    CrateRule {
        name: "matrix-view",
        may_depend_on: &["matrix-query"],
    },
    CrateRule {
        name: "matrix-engine",
        may_depend_on: &["matrix-query", "matrix-view"],
    },
    CrateRule {
        name: "matrix-render",
        may_depend_on: &["matrix-view", "matrix-engine"],
    },
    CrateRule {
        name: "matrix-wasm",
        may_depend_on: &[
            "matrix-query",
            "matrix-view",
            "matrix-engine",
            "matrix-render",
        ],
    },
    CrateRule {
        name: "matrix-architecture",
        may_depend_on: &[],
    },
];

#[derive(Debug, PartialEq)]
pub enum Violation {
    UnlistedCrate(String),
    ForbiddenDependency { from: String, to: String },
}

pub fn crate_violations(metadata: &Metadata) -> Vec<Violation> {
    let names: HashMap<&str, &str> = metadata
        .packages
        .iter()
        .map(|package| (package.id.as_str(), package.name.as_str()))
        .collect();
    let deps: HashMap<&str, &[NodeDep]> = metadata
        .resolve
        .nodes
        .iter()
        .map(|node| (node.id.as_str(), node.deps.as_slice()))
        .collect();
    let mut violations = Vec::new();
    for member in &metadata.workspace_members {
        let name = names.get(member.as_str()).copied().unwrap_or(member);
        let Some(rule) = TABLE.iter().find(|rule| rule.name == name) else {
            violations.push(Violation::UnlistedCrate(name.to_owned()));
            continue;
        };
        for dep in deps.get(member.as_str()).copied().unwrap_or_default() {
            if !metadata.workspace_members.contains(&dep.pkg) {
                continue;
            }
            let dep_name = names.get(dep.pkg.as_str()).copied().unwrap_or(&dep.pkg);
            if !rule.may_depend_on.contains(&dep_name) {
                violations.push(Violation::ForbiddenDependency {
                    from: name.to_owned(),
                    to: dep_name.to_owned(),
                });
            }
        }
    }
    violations
}
