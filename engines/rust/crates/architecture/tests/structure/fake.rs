use crate::crates::{Metadata, Node, NodeDep, Package, Resolve};

pub fn workspace(members: &[(&str, &[&str])]) -> Metadata {
    Metadata {
        packages: members
            .iter()
            .map(|(name, _)| Package {
                id: (*name).to_owned(),
                name: (*name).to_owned(),
            })
            .collect(),
        workspace_members: members.iter().map(|(name, _)| (*name).to_owned()).collect(),
        resolve: Resolve {
            nodes: members
                .iter()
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
