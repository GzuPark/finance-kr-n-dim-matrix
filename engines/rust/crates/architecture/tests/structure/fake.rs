use crate::crates::{Metadata, Node, NodeDep, Package, Resolve};

type Crates<'a> = &'a [(&'a str, &'a [&'a str])];

pub fn workspace(members: Crates) -> Metadata {
    graph(members, &[])
}

pub fn graph(members: Crates, externals: Crates) -> Metadata {
    let all = || members.iter().chain(externals);
    Metadata {
        packages: all()
            .map(|(name, _)| Package {
                id: (*name).to_owned(),
                name: (*name).to_owned(),
            })
            .collect(),
        workspace_members: members.iter().map(|(name, _)| (*name).to_owned()).collect(),
        resolve: Resolve {
            nodes: all()
                .map(|(name, deps)| Node {
                    id: (*name).to_owned(),
                    deps: deps
                        .iter()
                        .map(|dep| NodeDep {
                            pkg: (*dep).to_owned(),
                        })
                        .collect(),
                })
                .collect(),
        },
    }
}
