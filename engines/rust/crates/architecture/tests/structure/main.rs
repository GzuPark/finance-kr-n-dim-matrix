mod crates;
mod fake;
mod workspace;

use crates::{Violation, crate_violations};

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
