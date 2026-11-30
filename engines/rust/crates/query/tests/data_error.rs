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
