use std::fmt;

/// Data that could not be merged. Holds every problem found, never none.
#[derive(Debug)]
pub struct DataError {
    problems: Vec<DataProblem>,
}

impl DataError {
    pub(crate) fn new(problems: Vec<DataProblem>) -> DataError {
        DataError { problems }
    }

    pub fn problems(&self) -> &[DataProblem] {
        &self.problems
    }
}

impl fmt::Display for DataError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        let lines: Vec<String> = self.problems.iter().map(ToString::to_string).collect();
        formatter.write_str(&lines.join("\n"))
    }
}

impl std::error::Error for DataError {}

/// One problem, with the input it came from: `taxonomy`, `sources`, or the
/// name the caller gave a rule file.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DataProblem {
    InvalidJson { input: String, message: String },
    UnsupportedVersion { input: String },
    Unreadable { input: String, message: String },
}

impl fmt::Display for DataProblem {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            DataProblem::InvalidJson { input, message } => {
                write!(formatter, "{input}: not JSON: {message}")
            }
            DataProblem::UnsupportedVersion { input } => {
                write!(formatter, "{input}: schema_version is not 1")
            }
            DataProblem::Unreadable { input, message } => write!(formatter, "{input}: {message}"),
        }
    }
}
