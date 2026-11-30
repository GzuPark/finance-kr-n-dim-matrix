use crate::crates::{DepKind, Metadata, Node, NodeDep, Package, Resolve};

const ROOT: &str = "/engines/rust";

type Crates<'a> = &'a [(&'a str, &'a [&'a str])];

pub fn workspace(members: Crates) -> Metadata {
    graph(members, &[])
}

pub fn graph(members: Crates, externals: Crates) -> Metadata {
    let mut packages: Vec<Package> = members
        .iter()
        .map(|(name, _)| local_package(name, &format!("{ROOT}/crates/{name}/Cargo.toml")))
        .collect();
    packages.extend(externals.iter().map(|(name, _)| Package {
        id: (*name).to_owned(),
        name: (*name).to_owned(),
        manifest_path: format!("/registry/{name}/Cargo.toml"),
        source: Some("registry+fake".to_owned()),
    }));
    Metadata {
        workspace_root: ROOT.to_owned(),
        packages,
        workspace_members: members.iter().map(|(name, _)| (*name).to_owned()).collect(),
        resolve: Resolve {
            nodes: members
                .iter()
                .chain(externals)
                .map(|(name, deps)| Node {
                    id: (*name).to_owned(),
                    deps: deps.iter().map(|dep| dependency(dep)).collect(),
                })
                .collect(),
        },
    }
}

pub fn local_package(name: &str, manifest_path: &str) -> Package {
    Package {
        id: name.to_owned(),
        name: name.to_owned(),
        manifest_path: manifest_path.to_owned(),
        source: None,
    }
}

fn dependency(spec: &str) -> NodeDep {
    let (kind, name) = match spec.split_once(':') {
        Some((kind, name)) => (Some(kind.to_owned()), name),
        None => (None, spec),
    };
    NodeDep {
        pkg: name.to_owned(),
        dep_kinds: vec![DepKind { kind }],
    }
}
