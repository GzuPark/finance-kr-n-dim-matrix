mod support;

use matrix_query::Matrix;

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
            assert_eq!(matrix.rule(id), Some(rule), "{dir} {id}");
        }
    }
}

#[test]
fn the_taxonomy_lists_each_axis_in_file_order() {
    for dir in DATASETS {
        let files = support::files(dir).unwrap();
        let matrix = Matrix::new(&files.input()).unwrap();
        let taxonomy = matrix.taxonomy();

        for (key, members) in [
            ("accounts", taxonomy.accounts()),
            ("products", taxonomy.products()),
            ("metrics", taxonomy.metrics()),
            ("components", taxonomy.components()),
        ] {
            let read: Vec<(String, String)> = members
                .iter()
                .map(|member| (member.id().to_owned(), member.name().to_owned()))
                .collect();
            let recorded = files.taxonomy_members(key).unwrap();
            assert!(!recorded.is_empty(), "{dir} {key}");
            assert_eq!(read, recorded, "{dir} {key}");
        }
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
            assert_eq!(matrix.source(id), Some(source), "{dir} {id}");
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
                assert_eq!(other.rule(id), matrix.rule(id), "{dir} {id}");
            }
            assert_eq!(axis_ids(&other), axis_ids(&matrix), "{dir}");
        }
    }
}

#[test]
fn a_rule_id_in_two_files_is_an_error_in_either_order() {
    let files = support::files("tests/contract/data").unwrap();
    let first = r#"{"schema_version": 1, "rules": [{"id": "shared", "note": "first"}]}"#;
    let second = r#"{"schema_version": 1, "rules": [{"id": "shared", "note": "second"}]}"#;

    for rules in [
        vec![("a.json", first), ("b.json", second)],
        vec![("b.json", second), ("a.json", first)],
    ] {
        let mut input = files.input();
        input.rules = rules;
        assert!(Matrix::new(&input).is_err());
    }
}

#[test]
fn a_source_id_listed_twice_is_an_error() {
    let files = support::files("tests/contract/data").unwrap();
    let sources = r#"{"schema_version": 1, "sources": [{"id": "shared"}, {"id": "shared"}]}"#;
    let mut input = files.input();
    input.sources = sources;

    assert!(Matrix::new(&input).is_err());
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
    [
        taxonomy.accounts(),
        taxonomy.products(),
        taxonomy.metrics(),
        taxonomy.components(),
    ]
    .iter()
    .flat_map(|members| members.iter().map(|member| member.id().to_owned()))
    .collect()
}
