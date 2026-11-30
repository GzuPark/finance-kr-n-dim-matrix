mod crates;
mod fake;

use crates::{Violation, crate_violations};

#[test]
fn a_crate_missing_from_the_table_is_a_violation() {
    let metadata = fake::workspace(&["matrix-query", "matrix-unknown"]);

    assert_eq!(
        crate_violations(&metadata),
        vec![Violation::UnlistedCrate("matrix-unknown".to_owned())]
    );
}
