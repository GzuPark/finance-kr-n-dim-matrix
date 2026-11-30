mod support;

use matrix_query::{DataProblem, DatasetText, Matrix, Place};

fn malformed(input: &str, place: Place) -> DataProblem {
    DataProblem::MalformedFile {
        input: input.to_owned(),
        place,
    }
}

fn item(key: &str, index: usize) -> Place {
    Place::Item {
        key: key.to_owned(),
        index,
    }
}

#[test]
fn every_problem_of_every_input_is_reported_in_the_same_order_whatever_the_rule_file_order() {
    let files = support::files("tests/contract/data").unwrap();
    let a = r#"{"schema_version": 1, "rules": [{"note": "no id"}]}"#;
    let b = r#"{"schema_version": 1}"#;
    let expected = vec![
        DataProblem::UnsupportedVersion {
            input: "taxonomy".to_owned(),
        },
        malformed("sources", Place::File),
        malformed("a.json", item("rules", 0)),
        malformed(
            "b.json",
            Place::List {
                key: "rules".to_owned(),
            },
        ),
    ];

    for rules in [
        vec![("a.json", a), ("b.json", b)],
        vec![("b.json", b), ("a.json", a)],
    ] {
        let mut input = files.input();
        input.taxonomy = r#"{"schema_version": 2}"#;
        input.sources = "[]";
        input.rules = rules;
        assert_eq!(problems_of(&input), expected);
    }
}

#[test]
fn a_file_that_is_not_an_object_is_malformed() {
    let files = support::files("tests/contract/data").unwrap();
    let mut input = files.input();
    input.rules = vec![("list.json", "[]")];

    assert_eq!(
        problems_of(&input),
        vec![malformed("list.json", Place::File)]
    );
}

#[test]
fn a_missing_or_non_array_list_is_malformed_by_key() {
    let files = support::files("tests/contract/data").unwrap();
    let mut input = files.input();
    input.taxonomy = r#"{"schema_version": 1, "accounts": [], "products": {}, "metrics": []}"#;

    assert_eq!(
        problems_of(&input),
        vec![
            malformed(
                "taxonomy",
                Place::List {
                    key: "products".to_owned()
                }
            ),
            malformed(
                "taxonomy",
                Place::List {
                    key: "components".to_owned()
                }
            ),
        ]
    );
}

#[test]
fn only_the_first_unreadable_item_of_each_list_is_reported() {
    let files = support::files("tests/contract/data").unwrap();
    let mut input = files.input();
    input.taxonomy = r#"{
        "schema_version": 1,
        "accounts": [{"id": "a", "name": "A"}, {"id": 7, "name": "B"}, "c"],
        "products": [{"id": "p"}],
        "metrics": [],
        "components": []
    }"#;

    assert_eq!(
        problems_of(&input),
        vec![
            malformed("taxonomy", item("accounts", 1)),
            malformed("taxonomy", item("products", 0)),
        ]
    );
}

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
