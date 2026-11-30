use std::collections::{BTreeSet, HashMap};
use std::path::{Component, Path, PathBuf};

#[derive(serde::Deserialize)]
pub struct Metadata {
    pub workspace_root: String,
    pub packages: Vec<Package>,
    pub workspace_members: Vec<String>,
    pub resolve: Resolve,
}

#[derive(serde::Deserialize)]
pub struct Package {
    pub id: String,
    pub name: String,
    pub manifest_path: String,
    pub source: Option<String>,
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
    pub dep_kinds: Vec<DepKind>,
}

impl NodeDep {
    fn is_host_only(&self) -> bool {
        !self.dep_kinds.is_empty()
            && self
                .dep_kinds
                .iter()
                .all(|kind| matches!(kind.kind.as_deref(), Some("dev" | "build")))
    }
}

#[derive(serde::Deserialize)]
pub struct DepKind {
    pub kind: Option<String>,
}

struct CrateRule {
    name: &'static str,
    may_depend_on: &'static [&'static str],
    knows_browser: bool,
}

const BROWSER_CRATES: &[&str] = &["wasm-bindgen", "web-sys", "js-sys"];

const TABLE: &[CrateRule] = &[
    CrateRule {
        name: "matrix-query",
        may_depend_on: &[],
        knows_browser: false,
    },
    CrateRule {
        name: "matrix-view",
        may_depend_on: &["matrix-query"],
        knows_browser: false,
    },
    CrateRule {
        name: "matrix-engine",
        may_depend_on: &["matrix-query", "matrix-view"],
        knows_browser: false,
    },
    CrateRule {
        name: "matrix-render",
        may_depend_on: &["matrix-view", "matrix-engine"],
        knows_browser: true,
    },
    CrateRule {
        name: "matrix-wasm",
        may_depend_on: &[
            "matrix-query",
            "matrix-view",
            "matrix-engine",
            "matrix-render",
        ],
        knows_browser: true,
    },
    CrateRule {
        name: "matrix-architecture",
        may_depend_on: &[],
        knows_browser: false,
    },
];

#[derive(Debug, PartialEq)]
pub enum Violation {
    UnlistedCrate(String),
    ForbiddenDependency {
        from: String,
        to: String,
    },
    BrowserDependency {
        krate: String,
        browser: String,
    },
    OutsideWorkspace {
        package: String,
        manifest_path: String,
    },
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
    let mut violations: Vec<Violation> = metadata
        .packages
        .iter()
        .filter(|package| package.source.is_none())
        .filter(|package| {
            !normalize(Path::new(&package.manifest_path))
                .starts_with(normalize(Path::new(&metadata.workspace_root)))
        })
        .map(|package| Violation::OutsideWorkspace {
            package: package.name.clone(),
            manifest_path: package.manifest_path.clone(),
        })
        .collect();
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
        if !rule.knows_browser {
            for browser in reachable(member, &deps)
                .iter()
                .filter_map(|id| names.get(id.as_str()).copied())
                .filter(|dep_name| BROWSER_CRATES.contains(dep_name))
            {
                violations.push(Violation::BrowserDependency {
                    krate: name.to_owned(),
                    browser: browser.to_owned(),
                });
            }
        }
    }
    violations
}

fn reachable(from: &str, deps: &HashMap<&str, &[NodeDep]>) -> BTreeSet<String> {
    let mut seen = BTreeSet::new();
    let mut stack = vec![from.to_owned()];
    while let Some(id) = stack.pop() {
        for dep in deps.get(id.as_str()).copied().unwrap_or_default() {
            if dep.is_host_only() {
                continue;
            }
            if seen.insert(dep.pkg.clone()) {
                stack.push(dep.pkg.clone());
            }
        }
    }
    seen
}

fn normalize(path: &Path) -> PathBuf {
    let mut normal = PathBuf::new();
    for component in path.components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                normal.pop();
            }
            other => normal.push(other),
        }
    }
    normal
}
