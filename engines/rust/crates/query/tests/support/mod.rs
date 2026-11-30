use std::path::{Path, PathBuf};

pub fn contract_file(name: &str) -> String {
    let path = repository_root().join("tests/contract/data").join(name);
    std::fs::read_to_string(&path).unwrap_or_else(|error| panic!("{}: {error}", path.display()))
}

fn repository_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../..")
}
