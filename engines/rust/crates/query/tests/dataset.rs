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
