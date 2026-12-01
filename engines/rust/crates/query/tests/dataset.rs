mod support;

use matrix_query::{IdKind, Matrix, Member, QueryProblem, Scope};
use serde_json::Value;

const DATASETS: [&str; 2] = ["tests/contract/data", "data"];

#[test]
fn every_rule_is_read_by_its_id_as_recorded() {
    for dir in DATASETS {
        let files = support::files(dir).unwrap();
        let matrix = Matrix::new(&files.input()).unwrap();
        let recorded = files.recorded_rules().unwrap();

        assert!(!recorded.is_empty());
        for rule in &recorded {
            let id = rule.get("id").and_then(|id| id.as_str()).unwrap();
            assert_eq!(matrix.rule(id).ok(), Some(rule), "{dir} {id}");
        }
    }
}

#[test]
fn the_taxonomy_lists_each_axis_in_file_order() {
    for dir in DATASETS {
        let files = support::files(dir).unwrap();
        let matrix = Matrix::new(&files.input()).unwrap();
        let taxonomy = matrix.taxonomy();

        let pair = |id: &str, name: &str| (id.to_owned(), name.to_owned());
        let members = |list: &[Member]| -> Vec<(String, String)> {
            list.iter()
                .map(|member| pair(member.id(), member.name()))
                .collect()
        };
        for (key, read) in [
            ("accounts", members(taxonomy.accounts())),
            ("products", members(taxonomy.products())),
            (
                "metrics",
                taxonomy
                    .metrics()
                    .iter()
                    .map(|metric| pair(metric.id(), metric.name()))
                    .collect(),
            ),
            ("components", members(taxonomy.components())),
        ] {
            let recorded = files.taxonomy_members(key).unwrap();
            assert!(!recorded.is_empty(), "{dir} {key}");
            assert_eq!(read, recorded, "{dir} {key}");
        }
    }
}

#[test]
fn each_metric_has_the_scope_its_taxonomy_records() {
    for dir in DATASETS {
        let files = support::files(dir).unwrap();
        let matrix = Matrix::new(&files.input()).unwrap();
        let taxonomy: Value = serde_json::from_str(&files.taxonomy).unwrap();

        let read: Vec<(&str, &str)> = matrix
            .taxonomy()
            .metrics()
            .iter()
            .map(|metric| {
                let scope = match metric.scope() {
                    Scope::Combination => "combination",
                    Scope::Account => "account",
                };
                (metric.id(), scope)
            })
            .collect();
        let recorded: Vec<(&str, &str)> = taxonomy["metrics"]
            .as_array()
            .unwrap()
            .iter()
            .map(|metric| {
                (
                    metric["id"].as_str().unwrap(),
                    metric["scope"].as_str().unwrap(),
                )
            })
            .collect();
        assert!(read.iter().any(|(_, scope)| *scope == "account"), "{dir}");
        assert_eq!(read, recorded, "{dir}");
    }
}

#[test]
fn every_source_is_read_by_its_id_as_recorded() {
    for dir in DATASETS {
        let files = support::files(dir).unwrap();
        let matrix = Matrix::new(&files.input()).unwrap();
        let recorded = files.recorded_sources().unwrap();

        assert!(!recorded.is_empty());
        for source in &recorded {
            let id = source.get("id").and_then(|id| id.as_str()).unwrap();
            assert_eq!(matrix.source(id).ok(), Some(source), "{dir} {id}");
        }
    }
}

#[test]
fn the_order_of_rule_files_does_not_change_the_result() {
    for dir in DATASETS {
        let files = support::files(dir).unwrap();
        let matrix = Matrix::new(&files.input()).unwrap();

        let mut reversed = files.input();
        reversed.rules.reverse();
        let mut rotated = files.input();
        rotated.rules.rotate_left(1);

        for input in [reversed, rotated] {
            let other = Matrix::new(&input).unwrap();
            for rule in files.recorded_rules().unwrap() {
                let id = rule.get("id").and_then(|id| id.as_str()).unwrap();
                assert_eq!(other.rule(id).ok(), matrix.rule(id).ok(), "{dir} {id}");
            }
            assert_eq!(axis_ids(&other), axis_ids(&matrix), "{dir}");
        }
    }
}

#[test]
fn a_data_error_is_a_standard_error_that_names_its_input() {
    let files = support::files("tests/contract/data").unwrap();
    let mut input = files.input();
    input.rules = vec![("broken.json", "not json")];

    let load = || -> Result<Matrix, Box<dyn std::error::Error>> { Ok(Matrix::new(&input)?) };

    let message = load().err().unwrap().to_string();
    assert!(message.starts_with("broken.json: "), "{message}");
}

fn axis_ids(matrix: &Matrix) -> Vec<String> {
    let taxonomy = matrix.taxonomy();
    let ids = |members: &[Member]| {
        members
            .iter()
            .map(|member| member.id().to_owned())
            .collect::<Vec<_>>()
    };
    [
        ids(taxonomy.accounts()),
        ids(taxonomy.products()),
        taxonomy
            .metrics()
            .iter()
            .map(|metric| metric.id().to_owned())
            .collect(),
        ids(taxonomy.components()),
    ]
    .concat()
}

#[test]
fn a_rule_is_pending_exactly_when_it_is_proposed_or_passed() {
    let rules: Vec<Value> = ["proposed", "passed", "enacted", "notice"]
        .iter()
        .map(|status| {
            support::rule(
                &format!("rule_{status}"),
                serde_json::json!({ "legal_status": status }),
            )
        })
        .collect();
    let files = support::files("tests/contract/data").unwrap();
    let rules_text = support::rules_file(&rules);
    let matrix = Matrix::new(&matrix_query::DatasetText {
        taxonomy: &files.taxonomy,
        sources: &files.sources,
        rules: vec![("rules.json", &rules_text)],
    })
    .unwrap();

    let pending: Vec<Option<bool>> = ["proposed", "passed", "enacted", "notice", "missing"]
        .iter()
        .map(|status| matrix.pending(&format!("rule_{status}")).ok())
        .collect();

    assert_eq!(
        pending,
        [Some(true), Some(true), Some(false), Some(false), None]
    );
}

#[test]
fn an_unknown_rule_id_is_a_query_error_naming_it() {
    let matrix = Matrix::new(&support::files(DATASETS[0]).unwrap().input()).unwrap();

    let error = matrix.rule("nowhere").unwrap_err();

    assert!(matches!(
        error.problems(),
        [QueryProblem::UnknownId { kind: IdKind::Rule, id }] if id == "nowhere"
    ));
}

#[test]
fn an_unknown_source_id_is_a_query_error_naming_it() {
    let matrix = Matrix::new(&support::files(DATASETS[0]).unwrap().input()).unwrap();

    let error = matrix.source("nowhere").unwrap_err();

    assert!(matches!(
        error.problems(),
        [QueryProblem::UnknownId { kind: IdKind::Source, id }] if id == "nowhere"
    ));
}

#[test]
fn asking_whether_an_unknown_rule_is_pending_is_a_query_error_naming_it() {
    let matrix = Matrix::new(&support::files(DATASETS[0]).unwrap().input()).unwrap();

    let error = matrix.pending("nowhere").unwrap_err();

    assert!(matches!(
        error.problems(),
        [QueryProblem::UnknownId { kind: IdKind::Rule, id }] if id == "nowhere"
    ));
}
