mod support;

use matrix_query::Matrix;

#[test]
fn every_rule_of_the_fixed_dataset_is_read_by_its_id_as_recorded() {
    let files = support::files("tests/contract/data").unwrap();
    let matrix = Matrix::new(&files.input()).unwrap();
    let recorded = files.recorded_rules().unwrap();

    assert!(!recorded.is_empty());
    for rule in &recorded {
        let id = rule.get("id").and_then(|id| id.as_str()).unwrap();
        assert_eq!(matrix.rule(id), Some(rule), "{id}");
    }
}

#[test]
fn every_source_of_the_fixed_dataset_is_read_by_its_id_as_recorded() {
    let files = support::files("tests/contract/data").unwrap();
    let matrix = Matrix::new(&files.input()).unwrap();
    let recorded = files.recorded_sources().unwrap();

    assert!(!recorded.is_empty());
    for source in &recorded {
        let id = source.get("id").and_then(|id| id.as_str()).unwrap();
        assert_eq!(matrix.source(id), Some(source), "{id}");
    }
}
