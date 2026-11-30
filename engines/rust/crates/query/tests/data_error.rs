mod support;

use matrix_query::{DataProblem, DatasetText, Matrix};

fn problems_of(input: &DatasetText<'_>) -> Vec<DataProblem> {
    Matrix::new(input)
        .err()
        .map(|error| error.problems().to_vec())
        .unwrap_or_default()
}

#[test]
fn text_that_is_not_json_is_invalid_json() {
    let files = support::files("tests/contract/data").unwrap();
    let mut input = files.input();
    input.rules = vec![("broken.json", "not json")];

    let problems = problems_of(&input);

    assert!(
        matches!(problems.as_slice(), [DataProblem::InvalidJson { input, .. }] if input == "broken.json"),
        "{problems:?}"
    );
}

#[test]
fn a_file_whose_schema_version_is_not_1_reports_only_that() {
    let files = support::files("tests/contract/data").unwrap();
    let newer_taxonomy = r#"{"schema_version": 2, "accounts": "unread"}"#;
    let newer_sources = r#"{"schema_version": 2, "sources": "unread"}"#;
    let newer_rules = r#"{"schema_version": 2, "rules": "unread"}"#;

    let mut taxonomy = files.input();
    taxonomy.taxonomy = newer_taxonomy;
    let mut sources = files.input();
    sources.sources = newer_sources;
    let mut rules = files.input();
    rules.rules = vec![("newer.json", newer_rules)];

    for (input, name) in [
        (taxonomy, "taxonomy"),
        (sources, "sources"),
        (rules, "newer.json"),
    ] {
        assert_eq!(
            problems_of(&input),
            vec![DataProblem::UnsupportedVersion {
                input: name.to_owned()
            }]
        );
    }
}
