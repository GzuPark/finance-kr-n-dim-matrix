mod crates;
mod fake;
mod sources;
mod workspace;

use crates::{Violation, crate_violations};

#[test]
fn a_string_with_a_data_path_is_a_violation() {
    let source = r#"
        // data/rules/isa.json in a comment is not a string
        fn paths() -> [&'static str; 4] {
            ["../../data/rules/isa.json", "data/taxonomy.json", "my-data/x", "metadata/kind"]
        }
    "#;

    assert_eq!(
        sources::data_paths(source).unwrap(),
        vec!["../../data/rules/isa.json", "data/taxonomy.json"]
    );
}

#[test]
fn a_data_path_inside_a_macro_is_a_violation() {
    let source = r#"const TAXONOMY: &str = include_str!("../data/taxonomy.json");"#;

    assert_eq!(
        sources::data_paths(source).unwrap(),
        vec!["../data/taxonomy.json"]
    );
}

#[test]
fn the_workspace_follows_the_crate_table() {
    let metadata = workspace::metadata().unwrap();

    assert_eq!(crate_violations(&metadata), vec![]);
}

#[test]
fn a_crate_missing_from_the_table_is_a_violation() {
    let metadata = fake::workspace(&[("matrix-query", &[]), ("matrix-unknown", &[])]);

    assert_eq!(
        crate_violations(&metadata),
        vec![Violation::UnlistedCrate("matrix-unknown".to_owned())]
    );
}

#[test]
fn a_dependency_the_table_does_not_allow_is_a_violation() {
    let metadata = fake::workspace(&[
        ("matrix-query", &["matrix-view"]),
        ("matrix-view", &["matrix-query"]),
    ]);

    assert_eq!(
        crate_violations(&metadata),
        vec![Violation::ForbiddenDependency {
            from: "matrix-query".to_owned(),
            to: "matrix-view".to_owned(),
        }]
    );
}

#[test]
fn a_local_package_outside_the_rust_workspace_is_a_violation() {
    let mut metadata = fake::workspace(&[("matrix-query", &["matrix-typescript"])]);
    metadata.packages.push(fake::local_package(
        "matrix-typescript",
        "/engines/typescript/Cargo.toml",
    ));

    assert_eq!(
        crate_violations(&metadata),
        vec![Violation::OutsideWorkspace {
            package: "matrix-typescript".to_owned(),
            manifest_path: "/engines/typescript/Cargo.toml".to_owned(),
        }]
    );
}

#[test]
fn a_crate_that_must_not_know_the_browser_reaching_a_browser_crate_is_a_violation() {
    let metadata = fake::graph(
        &[
            ("matrix-query", &["serde-wasm-bindgen"]),
            ("matrix-view", &["matrix-query"]),
            ("matrix-engine", &["matrix-view"]),
            ("matrix-render", &["matrix-engine", "web-sys"]),
        ],
        &[
            ("serde-wasm-bindgen", &["wasm-bindgen"]),
            ("wasm-bindgen", &[]),
            ("web-sys", &["js-sys"]),
            ("js-sys", &["wasm-bindgen"]),
        ],
    );

    assert_eq!(
        crate_violations(&metadata),
        vec![
            Violation::BrowserDependency {
                krate: "matrix-query".to_owned(),
                browser: "wasm-bindgen".to_owned(),
            },
            Violation::BrowserDependency {
                krate: "matrix-view".to_owned(),
                browser: "wasm-bindgen".to_owned(),
            },
            Violation::BrowserDependency {
                krate: "matrix-engine".to_owned(),
                browser: "wasm-bindgen".to_owned(),
            },
        ]
    );
}
