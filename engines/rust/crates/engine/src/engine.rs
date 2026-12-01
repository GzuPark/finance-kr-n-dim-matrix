use std::rc::Rc;

use matrix_query::Matrix;
use matrix_view::{CubeModel, CubeQuery, CubeView, SliceError, cube};

use crate::scene::{Scene, SceneInput};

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

/// Whether a change left the state as it was. A caller tells listeners only
/// of `Changed`. RUST_ENGINE.md "알림".
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Outcome {
    Changed,
    Unchanged,
}

/// The state of a cube and what it shows, made without a canvas.
pub struct Engine {
    matrix: Rc<Matrix>,
    state: EngineState,
    model: CubeModel,
    scene: Option<Box<dyn Scene>>,
}

impl Engine {
    /// An engine of `date` with the default accounts.
    pub fn new(matrix: Rc<Matrix>, date: &str) -> Result<Engine, SliceError> {
        let model = whole(&matrix, date, None)?;
        let state = EngineState {
            date: date.to_owned(),
            accounts: model.accounts().to_vec(),
        };
        Ok(Engine {
            matrix,
            state,
            model,
            scene: None,
        })
    }

    pub fn state(&self) -> &EngineState {
        &self.state
    }

    /// What the cube shows now.
    pub fn model(&self) -> &CubeModel {
        &self.model
    }

    /// Puts `accounts` in the cube, in taxonomy order once each. An account
    /// the taxonomy lacks is an error and changes nothing.
    pub fn set_accounts(&mut self, accounts: &[&str]) -> Result<Outcome, SliceError> {
        let model = whole(&self.matrix, &self.state.date, Some(accounts))?;
        let state = EngineState {
            date: self.state.date.clone(),
            accounts: model.accounts().to_vec(),
        };
        Ok(self.commit(state, model))
    }

    /// Draws with `scene` from now on, starting with the cube as it is. A
    /// scene attached before replaces the one before.
    pub fn attach(&mut self, scene: Box<dyn Scene>) {
        self.scene = Some(scene);
        self.draw();
    }

    fn draw(&mut self) {
        if let Some(scene) = &mut self.scene {
            scene.apply(SceneInput { model: &self.model });
        }
    }

    /// The one place the state changes. `state` and `model` are already
    /// checked, so a change that failed never gets here.
    fn commit(&mut self, state: EngineState, model: CubeModel) -> Outcome {
        if state == self.state {
            return Outcome::Unchanged;
        }
        self.state = state;
        self.model = model;
        self.draw();
        Outcome::Changed
    }
}

fn whole(matrix: &Matrix, date: &str, accounts: Option<&[&str]>) -> Result<CubeModel, SliceError> {
    cube(
        matrix,
        &CubeQuery {
            date,
            accounts,
            view: &CubeView::Full,
            include_pending: false,
        },
    )
}
