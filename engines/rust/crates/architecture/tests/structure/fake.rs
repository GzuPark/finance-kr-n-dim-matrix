use crate::crates::{Metadata, Package};

pub fn workspace(members: &[&str]) -> Metadata {
    let packages: Vec<Package> = members
        .iter()
        .map(|name| Package {
            id: (*name).to_owned(),
            name: (*name).to_owned(),
        })
        .collect();
    Metadata {
        workspace_members: packages.iter().map(|package| package.id.clone()).collect(),
        packages,
    }
}
