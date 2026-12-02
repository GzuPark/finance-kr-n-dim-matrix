mod support;

use matrix_query::{DataProblem, DatasetText, IdKind, Matrix, Origin, Place};
use serde_json::json;

/// The origin of the input named `name`: the taxonomy, the sources, or a
/// rule file of that label.
fn origin(name: &str) -> Origin {
    match name {
        "taxonomy" => Origin::Taxonomy,
        "sources" => Origin::Sources,
        label => Origin::Rules {
            label: label.to_owned(),
        },
    }
}

fn malformed(input: &str, place: Place) -> DataProblem {
    DataProblem::MalformedFile {
        origin: origin(input),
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
            origin: origin("taxonomy"),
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

fn duplicate(kind: IdKind, id: &str, inputs: &[&str]) -> DataProblem {
    DataProblem::DuplicateId {
        kind,
        id: id.to_owned(),
        origins: inputs.iter().map(|input| origin(input)).collect(),
    }
}

#[test]
fn a_rule_id_in_two_files_names_both_files_in_either_order() {
    let files = support::files("tests/contract/data").unwrap();
    let a = support::rules_file(&[support::rule("shared", json!({}))]);
    let b = a.clone();

    for rules in [
        vec![("a.json", a.as_str()), ("b.json", b.as_str())],
        vec![("b.json", b.as_str()), ("a.json", a.as_str())],
    ] {
        let mut input = files.input();
        input.rules = rules;
        assert_eq!(
            problems_of(&input),
            vec![duplicate(IdKind::Rule, "shared", &["a.json", "b.json"])]
        );
    }
}

#[test]
fn a_duplicate_id_reads_as_its_inputs_then_what_repeats() {
    let files = support::files("tests/contract/data").unwrap();
    let rules = support::rules_file(&[support::rule("shared", json!({}))]);
    let mut input = files.input();
    input.rules = vec![("a.json", &rules), ("b.json", &rules)];

    let message = Matrix::new(&input).err().unwrap().to_string();

    assert_eq!(
        message,
        "a.json, b.json: rule id shared appears more than once"
    );
}

#[test]
fn ids_repeated_within_one_kind_are_duplicates_of_that_kind() {
    let files = support::files("tests/contract/data").unwrap();
    let mut input = files.input();
    input.taxonomy = r#"{
        "schema_version": 1,
        "accounts": [{"id": "same", "name": "A"}, {"id": "same", "name": "B"}],
        "products": [{"id": "same", "name": "P"}],
        "metrics": [],
        "components": []
    }"#;
    input.sources = r#"{"schema_version": 1, "sources": [{"id": "s"}, {"id": "s"}]}"#;
    input.rules = vec![];

    assert_eq!(
        problems_of(&input),
        vec![
            duplicate(IdKind::Account, "same", &["taxonomy", "taxonomy"]),
            duplicate(IdKind::Source, "s", &["sources", "sources"]),
        ]
    );
}

#[test]
fn duplicates_among_readable_files_are_reported_next_to_other_problems() {
    let files = support::files("tests/contract/data").unwrap();
    let good = support::rules_file(&[support::rule("shared", json!({}))]);
    let broken = support::rules_file(&[support::rule("shared", json!({})), json!({})]);
    let mut input = files.input();
    input.rules = vec![("a.json", &good), ("b.json", &good), ("c.json", &broken)];

    assert_eq!(
        problems_of(&input),
        vec![
            malformed("c.json", item("rules", 1)),
            duplicate(IdKind::Rule, "shared", &["a.json", "b.json"]),
        ]
    );
}

#[test]
fn a_rule_whose_component_the_taxonomy_lacks_is_reported() {
    let files = support::files("tests/contract/data").unwrap();
    let mut input = files.input();
    let rules = support::rules_file(&[support::rule(
        "r",
        json!({"component": "no_such_component"}),
    )]);
    input.rules = vec![("a.json", &rules)];

    assert_eq!(
        problems_of(&input),
        vec![DataProblem::UnknownComponent {
            origin: origin("a.json"),
            rule: "r".to_owned(),
            component: "no_such_component".to_owned(),
        }]
    );
}

#[test]
fn unknown_components_are_reported_in_rule_id_order() {
    let files = support::files("tests/contract/data").unwrap();
    let mut input = files.input();
    let first = support::rules_file(&[
        support::rule("z", json!({"component": "x"})),
        support::rule("b", json!({"component": "x"})),
    ]);
    let second = support::rules_file(&[support::rule("a", json!({"component": "x"}))]);
    input.rules = vec![("a.json", &first), ("b.json", &second)];

    let rules: Vec<String> = problems_of(&input)
        .into_iter()
        .filter_map(|problem| match problem {
            DataProblem::UnknownComponent { rule, .. } => Some(rule),
            _ => None,
        })
        .collect();
    assert_eq!(rules, ["a", "b", "z"]);
}

#[test]
fn components_are_not_checked_against_a_taxonomy_that_could_not_be_read() {
    let files = support::files("tests/contract/data").unwrap();
    let mut input = files.input();
    input.taxonomy = r#"{"schema_version": 2}"#;
    let rules = support::rules_file(&[support::rule(
        "r",
        json!({"component": "no_such_component"}),
    )]);
    input.rules = vec![("a.json", &rules)];

    assert_eq!(
        problems_of(&input),
        vec![DataProblem::UnsupportedVersion {
            origin: origin("taxonomy")
        }]
    );
}

#[test]
fn rule_files_sharing_a_name_report_problems_in_the_same_order_either_way() {
    let files = support::files("tests/contract/data").unwrap();
    let broken = "not json";
    let newer = r#"{"schema_version": 2}"#;

    let mut first = files.input();
    first.rules = vec![("r.json", broken), ("r.json", newer)];
    let mut second = files.input();
    second.rules = vec![("r.json", newer), ("r.json", broken)];

    assert_eq!(problems_of(&first), problems_of(&second));
}

#[test]
fn a_component_that_is_not_a_string_is_unknown() {
    let files = support::files("tests/contract/data").unwrap();
    let mut input = files.input();
    let rules = support::rules_file(&[
        support::rule("n", json!({"component": 5})),
        support::rule("z", json!({"component": null})),
    ]);
    input.rules = vec![("a.json", &rules)];

    assert_eq!(
        problems_of(&input),
        vec![
            DataProblem::UnknownComponent {
                origin: origin("a.json"),
                rule: "n".to_owned(),
                component: "5".to_owned(),
            },
            DataProblem::UnknownComponent {
                origin: origin("a.json"),
                rule: "z".to_owned(),
                component: "null".to_owned(),
            },
        ]
    );
}

#[test]
fn a_schema_version_that_json_reads_as_1_is_version_1() {
    let files = support::files("tests/contract/data").unwrap();
    for version in ["1.0", "1e0", "1.0000000000000001"] {
        let text = format!(r#"{{"schema_version": {version}, "rules": []}}"#);
        let mut input = files.input();
        input.rules = vec![("a.json", &text)];

        assert_eq!(problems_of(&input), vec![], "{version}");
    }
}

#[test]
fn a_schema_version_near_but_not_1_is_unsupported() {
    let files = support::files("tests/contract/data").unwrap();
    let mut input = files.input();
    input.rules = vec![("a.json", r#"{"schema_version": 1.1, "rules": []}"#)];

    assert_eq!(
        problems_of(&input),
        vec![DataProblem::UnsupportedVersion {
            origin: origin("a.json")
        }]
    );
}

#[test]
fn a_rule_without_the_fields_a_query_reads_is_malformed() {
    let files = support::files("tests/contract/data").unwrap();
    let mut no_metric = support::rule("no_metric", json!({}));
    if let Some(fields) = no_metric.as_object_mut() {
        fields.remove("metric");
    }
    let broken = [
        ("a.json", no_metric),
        (
            "b.json",
            support::rule("no_value", json!({"state": "value"})),
        ),
        (
            "c.json",
            support::rule("bad_products", json!({"products": "kr_stock_kospi"})),
        ),
    ];
    let texts: Vec<(&str, String)> = broken
        .iter()
        .map(|(name, rule)| (*name, support::rules_file(std::slice::from_ref(rule))))
        .collect();
    let mut input = files.input();
    input.rules = texts
        .iter()
        .map(|(name, text)| (*name, text.as_str()))
        .collect();

    assert_eq!(
        problems_of(&input),
        ["a.json", "b.json", "c.json"]
            .map(|name| malformed(name, item("rules", 0)))
            .to_vec()
    );
}

#[test]
fn a_value_rule_whose_value_is_null_is_malformed() {
    let files = support::files("tests/contract/data").unwrap();
    let rules = support::rules_file(&[support::rule(
        "null_value",
        json!({"state": "value", "value": null}),
    )]);
    let mut input = files.input();
    input.rules = vec![("a.json", &rules)];

    assert_eq!(
        problems_of(&input),
        vec![malformed("a.json", item("rules", 0))]
    );
}

#[test]
fn a_rule_whose_period_cannot_be_read_is_malformed() {
    let files = support::files("tests/contract/data").unwrap();
    let bad_end = support::rules_file(&[support::rule("bad_end", json!({"effective_to": 5}))]);
    let bad_start =
        support::rules_file(&[support::rule("bad_start", json!({"effective_from": null}))]);
    let mut input = files.input();
    input.rules = vec![("a.json", &bad_end), ("b.json", &bad_start)];

    assert_eq!(
        problems_of(&input),
        vec![
            malformed("a.json", item("rules", 0)),
            malformed("b.json", item("rules", 0)),
        ]
    );
}

#[test]
fn a_rule_whose_legal_or_review_status_cannot_be_read_is_malformed() {
    let files = support::files("tests/contract/data").unwrap();
    let legal = support::rules_file(&[support::rule("legal", json!({"legal_status": 1}))]);
    let review = support::rules_file(&[support::rule("review", json!({"review_status": null}))]);
    let mut input = files.input();
    input.rules = vec![("a.json", &legal), ("b.json", &review)];

    assert_eq!(
        problems_of(&input),
        vec![
            malformed("a.json", item("rules", 0)),
            malformed("b.json", item("rules", 0)),
        ]
    );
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

#[test]
fn a_metric_without_a_scope_the_engine_knows_is_malformed() {
    let files = support::files("tests/contract/data").unwrap();
    for (metrics, index) in [
        (
            r#"[{"id": "a", "name": "A", "scope": "account"}, {"id": "b", "name": "B"}]"#,
            1,
        ),
        (r#"[{"id": "a", "name": "A", "scope": "cell"}]"#, 0),
    ] {
        let taxonomy = format!(
            r#"{{"schema_version": 1, "accounts": [], "products": [], "metrics": {metrics}, "components": []}}"#
        );
        let mut input = files.input();
        input.taxonomy = &taxonomy;
        input.rules = vec![];

        assert_eq!(
            problems_of(&input),
            vec![malformed("taxonomy", item("metrics", index))],
            "{metrics}"
        );
    }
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
        matches!(problems.as_slice(), [DataProblem::InvalidJson { origin: found, .. }] if *found == origin("broken.json")),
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
                origin: origin(name)
            }]
        );
    }
}

fn rate_rule(id: &str, rate: &str) -> serde_json::Value {
    support::rule(
        id,
        json!({"state": "value", "value": {"type": "rate", "rate": rate, "base": "sale_proceeds"}}),
    )
}

fn unsupported_rate(input: &str, rule: &str) -> DataProblem {
    DataProblem::UnsupportedRate {
        origin: origin(input),
        rule: rule.to_owned(),
    }
}

#[test]
fn a_rate_with_more_than_fifteen_places_or_too_large_to_hold_is_unsupported() {
    let files = support::files("tests/contract/data").unwrap();
    let mut input = files.input();
    let rules = support::rules_file(&[
        rate_rule("fifteen_places", "0.000000000000001"),
        rate_rule("sixteen_places", "0.0000000000000001"),
        rate_rule("forty_digits", &format!("1{}", "0".repeat(39))),
        rate_rule("not_a_rate", "0.50"),
        support::rule(
            "number_rate",
            json!({"state": "value", "value": {"type": "rate", "rate": 0.5, "base": "sale_proceeds"}}),
        ),
    ]);
    input.rules = vec![("a.json", &rules)];

    assert_eq!(
        problems_of(&input),
        vec![
            unsupported_rate("a.json", "forty_digits"),
            unsupported_rate("a.json", "not_a_rate"),
            unsupported_rate("a.json", "number_rate"),
            unsupported_rate("a.json", "sixteen_places"),
        ]
    );
}

fn fee_rule(id: &str, products: &[&str], rate: &str) -> serde_json::Value {
    support::rule(
        id,
        json!({
            "metric": "sample_fee",
            "products": products,
            "state": "value",
            "value": {"type": "rate", "rate": rate, "base": "sale_proceeds"}
        }),
    )
}

#[test]
fn rates_of_one_cell_adding_up_to_more_than_a_thousand_are_unsupported() {
    let files = support::files("tests/contract/data").unwrap();
    let mut input = files.input();
    let rules = support::rules_file(&[
        fee_rule("a", &["sample_product", "us_stock"], "600"),
        fee_rule("b", &["sample_product"], "400.000000000000001"),
        fee_rule("c", &["us_stock"], "400"),
        rate_rule("d", "600"),
        rate_rule("e", "400.000000000000001"),
    ]);
    input.rules = vec![("a.json", &rules)];

    assert_eq!(
        problems_of(&input),
        vec![
            DataProblem::UnsupportedRateSum {
                account: "general".to_owned(),
                product: None,
                metric: "sample_limit".to_owned(),
            },
            DataProblem::UnsupportedRateSum {
                account: "general".to_owned(),
                product: Some("sample_product".to_owned()),
                metric: "sample_fee".to_owned(),
            },
        ]
    );
}

#[test]
fn an_account_or_product_listed_twice_counts_its_rate_once() {
    let files = support::files("tests/contract/data").unwrap();
    let mut input = files.input();
    let mut rule = fee_rule("a", &["sample_product", "sample_product"], "600");
    rule["accounts"] = json!(["general", "general"]);
    let rules = support::rules_file(&[rule]);
    input.rules = vec![("a.json", &rules)];

    assert_eq!(problems_of(&input), vec![]);
}

#[test]
fn a_rule_id_in_two_files_counts_its_rate_once() {
    let files = support::files("tests/contract/data").unwrap();
    let mut input = files.input();
    let rules = support::rules_file(&[fee_rule("x", &["sample_product"], "600")]);
    input.rules = vec![("a.json", &rules), ("b.json", &rules)];

    assert_eq!(
        problems_of(&input),
        vec![duplicate(IdKind::Rule, "x", &["a.json", "b.json"])]
    );
}
