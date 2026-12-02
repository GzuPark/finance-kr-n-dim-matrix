use std::rc::Rc;

use serde::Serialize;

use matrix_query::{GridSlice, Matrix};
use matrix_view::{
    CellRef, CubeModel, CubeQuery, CubeView, Situation, Slice, SliceError, SliceQuery, SliceRef,
    cube,
};

use crate::scene::{Scene, SceneInput};

/// What the engine shows, as one value. RUST_ENGINE.md "엔진의 상태".
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
pub struct EngineState {
    date: String,
    accounts: Vec<String>,
    view: CubeView,
    /// Only a cell the model can pick: in the cube and not dimmed.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[cfg_attr(feature = "ts", ts(optional))]
    selection: Option<CellRef>,
    /// Named as the TypeScript engine names it in JS.
    #[serde(rename = "autoRotate")]
    #[cfg_attr(feature = "ts", ts(rename = "autoRotate"))]
    auto_rotate: bool,
    /// Named as the TypeScript engine names it in JS.
    #[serde(rename = "frontLocked")]
    #[cfg_attr(feature = "ts", ts(rename = "frontLocked"))]
    front_locked: bool,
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

    /// What part of the cube is looked at.
    pub fn view(&self) -> &CubeView {
        &self.view
    }

    /// The selected cell, if any. DISPLAY.md "칸 고르기".
    pub fn selection(&self) -> Option<&CellRef> {
        self.selection.as_ref()
    }

    /// Whether the cube turns by itself. Off at first.
    pub fn auto_rotate(&self) -> bool {
        self.auto_rotate
    }

    /// Whether a drag leaves the head-on view faced. Locked at first.
    /// DISPLAY.md "단면 분리".
    pub fn front_locked(&self) -> bool {
        self.front_locked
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
        let model = shown(&matrix, date, None, &CubeView::Full, None)?;
        let state = EngineState {
            date: date.to_owned(),
            accounts: model.accounts().to_vec(),
            view: CubeView::Full,
            selection: None,
            auto_rotate: false,
            front_locked: true,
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

    pub(crate) fn matrix(&self) -> &Matrix {
        &self.matrix
    }

    /// What the cube shows now.
    pub fn model(&self) -> &CubeModel {
        &self.model
    }

    /// Puts `accounts` in the cube, in taxonomy order once each. The view
    /// and the selection stay unless the cube loses them: the whole cube is
    /// then looked at, and the selection is cleared, in the same change. An
    /// account the taxonomy lacks is an error and changes nothing.
    pub fn set_accounts(&mut self, accounts: &[&str]) -> Result<Outcome, SliceError> {
        let state = EngineState {
            accounts: in_taxonomy_order(&self.matrix, accounts),
            ..self.state.clone()
        };
        self.settle(state, Asked::Accounts)
    }

    /// Looks at `view`. A selection the view dims or lacks is cleared in the
    /// same change. A slice the cube lacks is an error and changes nothing.
    pub fn set_view(&mut self, view: CubeView) -> Result<Outcome, SliceError> {
        let state = EngineState {
            view,
            ..self.state.clone()
        };
        self.settle(state, Asked::View)
    }

    /// Selects `cell`, or clears the selection with `None`. A cell the model
    /// cannot pick is an error and changes nothing.
    pub fn select(&mut self, cell: Option<CellRef>) -> Result<Outcome, SliceError> {
        let state = EngineState {
            selection: cell,
            ..self.state.clone()
        };
        self.commit(state)
    }

    /// Turns the cube by itself, or stops it. The cube and its model stay
    /// as they are; only the scene is told.
    pub fn set_auto_rotate(&mut self, on: bool) -> Outcome {
        if on == self.state.auto_rotate {
            return Outcome::Unchanged;
        }
        self.state.auto_rotate = on;
        self.draw();
        Outcome::Changed
    }

    /// Locks turning the head-on view, or unlocks it. Like auto rotate, it
    /// changes the scene only, and stays through changes of view.
    pub fn set_front_locked(&mut self, on: bool) -> Outcome {
        if on == self.state.front_locked {
            return Outcome::Unchanged;
        }
        self.state.front_locked = on;
        self.draw();
        Outcome::Changed
    }

    /// Steps out of the front into its slice, and out of a slice into the
    /// whole cube. In the whole cube it is unchanged.
    pub fn back(&mut self) -> Result<Outcome, SliceError> {
        self.set_view(back_of(&self.state.view))
    }

    /// The values of the slice looked at, on the state's date and accounts,
    /// read in `situation`. The whole cube has none.
    pub fn slice(&self, situation: Option<Situation>) -> Result<Option<Slice>, SliceError> {
        let (CubeView::Slice(shown) | CubeView::Front(shown)) = &self.state.view else {
            return Ok(None);
        };
        let accounts = self
            .state
            .accounts
            .iter()
            .map(String::as_str)
            .collect::<Vec<_>>();
        matrix_view::slice(
            &self.matrix,
            &SliceQuery {
                date: &self.state.date,
                accounts: Some(&accounts),
                slice: grid_slice(shown),
                situation,
                include_pending: false,
            },
        )
        .map(Some)
    }

    /// Draws with `scene` from now on, starting with the cube as it is. A
    /// scene attached before replaces the one before.
    pub fn attach(&mut self, scene: Box<dyn Scene>) {
        self.scene = Some(scene);
        self.draw();
    }

    /// Stops drawing and drops the scene, which frees what it drew with.
    /// Detaching again does nothing.
    pub fn detach(&mut self) {
        self.scene = None;
    }

    /// Puts the camera of the scene back where it starts. Without a scene
    /// it does nothing.
    pub fn reset_camera(&mut self) {
        if let Some(scene) = &mut self.scene {
            scene.reset_camera();
        }
    }

    fn draw(&mut self) {
        if let Some(scene) = &mut self.scene {
            scene.apply(SceneInput {
                model: &self.model,
                auto_rotate: self.state.auto_rotate,
                front_locked: self.state.front_locked,
            });
        }
    }

    /// Commits `state`, letting go of what the cube no longer has but the
    /// change did not ask for: a slice falls back to the whole cube, and a
    /// selection is cleared. It stays one change, since a commit that fails
    /// changes nothing.
    fn settle(&mut self, mut state: EngineState, asked: Asked) -> Result<Outcome, SliceError> {
        loop {
            match self.commit(state.clone()) {
                // The whole cube has no slice to lose, so a `NotInCube` there
                // has nothing to fall back to and is returned.
                Err(SliceError::NotInCube { .. })
                    if asked == Asked::Accounts && state.view != CubeView::Full =>
                {
                    state.view = CubeView::Full;
                }
                Err(SliceError::NotSelectable(_)) if state.selection.is_some() => {
                    state.selection = None;
                }
                committed => return committed,
            }
        }
    }

    /// The one place the state changes. The model is made from `state`
    /// alone, and only when `state` differs, so an unchanged state costs no
    /// query and the model cannot lag behind the state. A change the query
    /// rejects returns before anything is replaced.
    fn commit(&mut self, state: EngineState) -> Result<Outcome, SliceError> {
        if state == self.state {
            return Ok(Outcome::Unchanged);
        }
        let model = model_of(&self.matrix, &state)?;
        self.state = state;
        self.model = model;
        self.draw();
        Ok(Outcome::Changed)
    }
}

/// `accounts` once each, those of the taxonomy in its order and then any
/// other in the order given. An account the taxonomy lacks is kept so the
/// state differs and the query names it.
fn in_taxonomy_order(matrix: &Matrix, accounts: &[&str]) -> Vec<String> {
    let known = matrix.taxonomy().accounts();
    let mut ordered: Vec<String> = known
        .iter()
        .map(|account| account.id())
        .filter(|id| accounts.contains(id))
        .map(str::to_owned)
        .collect();
    for id in accounts {
        if !ordered.iter().any(|kept| kept == id) {
            ordered.push((*id).to_owned());
        }
    }
    ordered
}

/// What a change was asked for, which must hold while the rest gives way.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Asked {
    Accounts,
    View,
}

/// Where `back` goes from each view. DISPLAY.md "단면 분리".
fn back_of(view: &CubeView) -> CubeView {
    match view {
        CubeView::Full | CubeView::Slice(_) => CubeView::Full,
        CubeView::Front(slice) => CubeView::Slice(slice.clone()),
    }
}

fn grid_slice(slice: &SliceRef) -> GridSlice<'_> {
    match slice {
        SliceRef::Account(id) => GridSlice::Account(id),
        SliceRef::Product(id) => GridSlice::Product(id),
        SliceRef::Metric(id) => GridSlice::Metric(id),
    }
}

fn model_of(matrix: &Matrix, state: &EngineState) -> Result<CubeModel, SliceError> {
    let accounts: Vec<&str> = state.accounts.iter().map(String::as_str).collect();
    shown(
        matrix,
        &state.date,
        Some(&accounts),
        &state.view,
        state.selection.as_ref(),
    )
}

fn shown(
    matrix: &Matrix,
    date: &str,
    accounts: Option<&[&str]>,
    view: &CubeView,
    selection: Option<&CellRef>,
) -> Result<CubeModel, SliceError> {
    cube(
        matrix,
        &CubeQuery {
            date,
            accounts,
            view,
            selection,
            include_pending: false,
        },
    )
}
