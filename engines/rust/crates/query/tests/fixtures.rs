mod support;

#[test]
fn tests_read_the_fixed_dataset_from_the_repository_root() {
    let taxonomy = support::contract_file("taxonomy.json").unwrap();

    assert!(taxonomy.contains("\"schema_version\""));
}
