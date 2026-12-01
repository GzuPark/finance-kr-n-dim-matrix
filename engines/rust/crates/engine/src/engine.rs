use std::rc::Rc;

use matrix_query::Matrix;
use matrix_view::{CubeModel, CubeQuery, CubeView, SliceError, cube};

/// What the engine shows, as one value. RUST_ENGINE.md "엔진의 상태".
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EngineState {
    date: String,
    accounts: Vec<String>,
}

impl EngineState {
    /// The query date, set when the engine is made and never changed.
    pub fn date(&self) -> &str {
        &self.date
    }

    /// The accounts in the cube, in taxonomy order.
    pub fn accounts(&self) -> &[String] {
        &self.accounts
    }
}

/// The state of a cube and what it shows, made without a canvas.
pub struct Engine {
    state: EngineState,
    model: CubeModel,
}

impl Engine {
    /// An engine of `date` with the default accounts.
    pub fn new(matrix: Rc<Matrix>, date: &str) -> Result<Engine, SliceError> {
        let model = cube(
            &matrix,
            &CubeQuery {
                date,
                accounts: None,
                view: &CubeView::Full,
                include_pending: false,
            },
        )?;
        let state = EngineState {
            date: date.to_owned(),
            accounts: model.accounts().to_vec(),
        };
        Ok(Engine { state, model })
    }

    pub fn state(&self) -> &EngineState {
        &self.state
    }

    /// What the cube shows now.
    pub fn model(&self) -> &CubeModel {
        &self.model
    }
}
